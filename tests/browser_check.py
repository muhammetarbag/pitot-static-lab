#!/usr/bin/env python3
"""Pitot-Static Lab tarayıcı kabul testi (SPEC v2, "Bitti sayılır").

Gerçek arayüzü Chromium'da açar, her arızayı kendi düğmesinden tetikler,
belirtileri window.readPitotState() ile doğrular, alternatif statik, pitot
ısıtma, buzlanma, STD/QNH, P_msl ve ISA sapması kontrollerini arayüzden
değiştirir, konsol hatası ve 390x844'te yatay taşma olmadığını denetler.

Ortam değişkenleri:
    LAB_URL        Varsayılan http://127.0.0.1:3034/
    CHROMIUM_PATH  Verilirse executable_path olarak kullanılır (indirme yok).

Kullanım:
    LAB_URL=http://127.0.0.1:3034/ .venv/bin/python tests/browser_check.py
    .venv/bin/python tests/browser_check.py --screenshots artifacts/shots
"""

from __future__ import annotations

import argparse
import math
import os
import sys
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import Browser, Page, TimeoutError as PlaywrightTimeoutError
from playwright.sync_api import sync_playwright

DEFAULT_URL = "http://127.0.0.1:3034/"
DESKTOP_VIEWPORT = {"width": 1440, "height": 900}
MOBILE_VIEWPORT = {"width": 390, "height": 844}
STEP_10 = 'button[aria-label="Simülasyonu 10 saniye ilerlet"]'
STEP_1 = 'button[aria-label="Simülasyonu 1 saniye ilerlet"]'
FAULT_IDS = (
    "pitotInletBlocked",
    "pitotInletDrainBlocked",
    "staticBlocked",
    "staticLeakCabin",
    "pitotHeatFail",
)


class CheckFailure(AssertionError):
    """Bir denetimin kaldığını bildirir."""


class Report:
    def __init__(self) -> None:
        self.total = 0
        self.failures: list[tuple[str, str, str]] = []

    def ok(self, cid: str, desc: str) -> None:
        self.total += 1

    def fail(self, cid: str, desc: str, exc: BaseException) -> None:
        self.total += 1
        self.failures.append((cid, desc, str(exc) or exc.__class__.__name__))


@contextmanager
def check(report: Report, cid: str, desc: str):
    try:
        yield
    except Exception as exc:  # noqa: BLE001 - her denetim raporlanır
        report.fail(cid, desc, exc)
    else:
        report.ok(cid, desc)


def expect_true(name: str, condition: bool, detail: object = "") -> None:
    if not condition:
        raise CheckFailure(f"{name} sağlanmadı (değer: {detail})")


def expect_near(name: str, actual: float, expected: float, tol: float) -> None:
    if math.isnan(actual) or math.isnan(expected):
        raise CheckFailure(f"{name}: NaN (gerçek {actual}, beklenen {expected})")
    if abs(actual - expected) > tol:
        raise CheckFailure(f"{name}: {actual:.2f}, beklenen {expected:.2f} ± {tol}")


def expect_lt(name: str, actual: float, limit: float) -> None:
    if math.isnan(actual) or not actual < limit:
        raise CheckFailure(f"{name}: {actual:.2f} < {limit} olmalı")


def expect_gt(name: str, actual: float, limit: float) -> None:
    if math.isnan(actual) or not actual > limit:
        raise CheckFailure(f"{name}: {actual:.2f} > {limit} olmalı")


# --------------------------------------------------------------- arayüz yardımcıları


def attach_error_listeners(page: Page, errors: list[str]) -> None:
    def on_console(message) -> None:
        if message.type == "error":
            errors.append(f"console: {message.text}")

    page.on("console", on_console)
    page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))


def wait_until(page: Page, expression: str, label: str, timeout: int = 15000) -> None:
    try:
        page.wait_for_function(expression, timeout=timeout)
    except PlaywrightTimeoutError as exc:
        raise CheckFailure(f"{label}: koşul sağlanmadı ({expression})") from exc


def open_lab(page: Page, url: str) -> None:
    page.goto(url, wait_until="load")
    wait_until(page, "() => typeof window.readPitotState === 'function'", "readPitotState kancası")
    wait_until(
        page,
        "() => document.querySelector('[data-fault=\"pitotInletBlocked\"]') !== null",
        "arıza düğmeleri çizildi",
    )


def read(page: Page) -> dict:
    return page.evaluate("() => window.readPitotState()")


def readings(page: Page) -> dict:
    return read(page)["readings"]


def sim_time(page: Page) -> float:
    return read(page)["readings"]["timeS"]


def pause(page: Page) -> None:
    page.click('[data-speed="0"]')
    wait_until(page, "() => window.readPitotState().speed === 0", "duraklat")


def reset_lab(page: Page, profile: str = "seyir") -> None:
    """Sıfırla + profili kur. `reset` eylemi profili koruduğu için açıkça seçilir."""
    pause(page)
    page.click('[data-action="reset"]')
    wait_until(page, "() => window.readPitotState().readings.timeS < 0.5", "sıfırla")
    set_profile(page, profile)


def advance_by(page: Page, selector: str, amount: int) -> None:
    before = sim_time(page)
    page.click(selector)
    wait_until(
        page,
        f"() => window.readPitotState().readings.timeS > {before + amount - 0.5}",
        f"+{amount} s adımı",
    )


def step_seconds(page: Page, seconds: int) -> None:
    tens, ones = divmod(int(seconds), 10)
    for _ in range(tens):
        advance_by(page, STEP_10, 10)
    for _ in range(ones):
        advance_by(page, STEP_1, 1)


def set_fault(page: Page, fault_id: str, on: bool) -> None:
    expected = "true" if on else "false"
    current = read(page)["state"]["faults"][fault_id]
    selector = f'[data-fault="{fault_id}"]'
    if current != on:
        page.click(selector)
        wait_until(
            page,
            f"() => window.readPitotState().state.faults['{fault_id}'] === {expected}",
            f"{fault_id} arızası {'aç' if on else 'kapat'}",
        )
    pressed = page.get_attribute(selector, "aria-pressed")
    expect_true(f"{fault_id} düğmesi aria-pressed", pressed == expected, pressed)


SWITCHES = {
    "pitot-heat": ("pitotHeat", "Pitot ısıtma"),
    "alt-static": ("altStatic", "Alternatif statik"),
    "icing": ("icing", "Buzlanma ortamı"),
    "std": ("std", "STD"),
}


def set_switch(page: Page, control: str, on: bool) -> None:
    key, label = SWITCHES[control]
    current = read(page)["state"]["controls"][key]
    selector = f'[data-control="{control}"]'
    if current != on:
        page.click(selector)
        wait_until(
            page,
            f"() => window.readPitotState().state.controls.{key} === {str(on).lower()}",
            f"{label} {'aç' if on else 'kapat'}",
        )
    pressed = page.get_attribute(selector, "aria-pressed")
    expect_true(f"{label} aria-pressed", pressed == str(on).lower(), pressed)


def set_profile(page: Page, profile_id: str) -> None:
    page.click(f'[data-control="profile"][data-profile="{profile_id}"]')
    wait_until(
        page,
        f"() => window.readPitotState().state.profileId === '{profile_id}'",
        f"{profile_id} profili",
    )


def fill_control(page: Page, control: str, value: float, predicate: str) -> None:
    page.fill(f'[data-control="{control}"]', str(value))
    wait_until(page, predicate, f"{control} = {value}")


# ------------------------------------------------------------------- senaryolar


def scenario_pitot_inlet_blocked(page: Page, report: Report) -> None:
    with check(
        report,
        "F1.1",
        "pitotInletBlocked: 10 s'de IAS 45–55 kt (SPEC 40–50), ALT/VSI normal",
    ):
        reset_lab(page)
        set_fault(page, "pitotInletBlocked", True)
        step_seconds(page, 10)
        r = readings(page)
        expect_gt("IAS", r["iasKt"], 45)
        expect_lt("IAS", r["iasKt"], 55)
        expect_near("ALT", r["altFt"], 35000, 5)
        expect_near("VSI", r["vsiFpm"], 0, 5)
        expect_near("gerçek CAS", r["trueCasKt"], 264, 0.01)
        expect_true("pitotInletBlocked bayrağı", r["pitotInletBlocked"], r["pitotInletBlocked"])

    with check(report, "F1.2", "pitotInletBlocked: 20 s'de IAS < 10 kt"):
        step_seconds(page, 10)
        r = readings(page)
        expect_lt("IAS", r["iasKt"], 10)
        expect_near("ALT", r["altFt"], 35000, 5)

    with check(
        report,
        "F1.3",
        "pitotInletBlocked: 30 s'de IAS ≈ 0, SAT_adc = TAT, TAS_adc < 10 kt",
    ):
        step_seconds(page, 10)
        r = readings(page)
        expect_lt("IAS", r["iasKt"], 3)
        expect_near("SAT_adc − TAT", r["satAdcC"] - r["tatC"], 0, 0.15)
        expect_lt("TAS_adc", r["adcTasKt"], 10)
        expect_near("TAT doğru", r["tatC"], -27.8, 0.2)
        expect_true("pitotInletBlocked", r["pitotInletBlocked"], r["pitotInletBlocked"])
        expect_true("pitotDrainBlocked kapalı", not r["pitotDrainBlocked"], r["pitotDrainBlocked"])


def scenario_pitot_inlet_drain_blocked(page: Page, report: Report) -> None:
    with check(
        report,
        "F2.1",
        "pitotInletDrainBlocked: tırmanışta hat donar, IAS artar, ALT/VSI doğru",
    ):
        reset_lab(page, "tirmanis")
        step_seconds(page, 1)
        before = readings(page)
        set_fault(page, "pitotInletDrainBlocked", True)
        step_seconds(page, 60)
        r = readings(page)
        expect_near("pitot hattı dondu", r["pPlPa"], before["pPlPa"], 1)
        expect_gt("IAS artışı", r["iasKt"], 275)
        expect_near("ALT", r["altFt"], r["trueAltFt"], 1)
        expect_near("VSI", r["vsiFpm"], 1800, 5)
        expect_true("pitotDrainBlocked", r["pitotDrainBlocked"], r["pitotDrainBlocked"])

    with check(
        report,
        "F2.2",
        "pitotInletDrainBlocked: alçalmada IAS azalır, hat donmuş kalır",
    ):
        reset_lab(page, "alcalma")
        step_seconds(page, 1)
        before = readings(page)
        set_fault(page, "pitotInletDrainBlocked", True)
        step_seconds(page, 60)
        r = readings(page)
        expect_lt("IAS azalışı", r["iasKt"], before["iasKt"] - 15)
        expect_near("pitot hattı dondu", r["pPlPa"], before["pPlPa"], 1)
        expect_near("ALT", r["altFt"], r["trueAltFt"], 1)


def scenario_static_blocked(page: Page, report: Report) -> None:
    with check(
        report,
        "F3.1",
        "staticBlocked: altimetre donar, VSI 0'a iner, tırmanışta IAS düşük",
    ):
        reset_lab(page, "tirmanis")
        step_seconds(page, 1)
        frozen_alt = readings(page)["altFt"]
        set_fault(page, "staticBlocked", True)
        step_seconds(page, 30)
        r = readings(page)
        expect_near("ALT dondu", r["altFt"], frozen_alt, 1)
        expect_near("VSI", r["vsiFpm"], 0, 20)
        expect_lt("IAS düşük", r["iasKt"], r["trueCasKt"] - 20)
        expect_true("gerçekten tırmanıldı", r["trueAltFt"] > frozen_alt + 500, r["trueAltFt"])
        expect_true("staticBlocked bayrağı", r["staticBlocked"], r["staticBlocked"])
        expect_true("pitot hattı normal", not r["pitotBlocked"], r["pitotBlocked"])

    with check(
        report,
        "F3.2",
        "staticBlocked + alternatif statik statik hattı canlandırır",
    ):
        set_switch(page, "alt-static", True)
        step_seconds(page, 30)
        r = readings(page)
        expect_true("staticBlocked kapandı", not r["staticBlocked"], r["staticBlocked"])
        expect_true("altStaticActive", r["altStaticActive"], r["altStaticActive"])
        expect_near("ALT ≈ gerçek", r["altFt"], r["trueAltFt"], 150)
        expect_near("VSI ≈ gerçek", r["vsiFpm"], r["trueVsFpm"], 100)

    with check(
        report,
        "F3.3",
        "staticBlocked + alçalma: IAS yüksek okur, altimetre donar",
    ):
        reset_lab(page, "alcalma")
        step_seconds(page, 1)
        frozen_alt = readings(page)["altFt"]
        set_fault(page, "staticBlocked", True)
        step_seconds(page, 120)
        r = readings(page)
        expect_gt("IAS yüksek", r["iasKt"], r["trueCasKt"] + 30)
        expect_true("gerçekten alçalındı", r["trueAltFt"] < frozen_alt - 1000, r["trueAltFt"])
        expect_near("ALT dondu", r["altFt"], frozen_alt, 1)


def scenario_static_leak_cabin(page: Page, report: Report) -> None:
    with check(
        report,
        "F4.1",
        "staticLeakCabin: sızıntı anında VSI kısa bir alçalma gösterir",
    ):
        reset_lab(page)
        step_seconds(page, 1)
        before = readings(page)
        set_fault(page, "staticLeakCabin", True)
        step_seconds(page, 1)
        r = readings(page)
        expect_lt("sızıntı anı VSI", r["vsiFpm"], -100)
        expect_lt("ALT düştü", r["altFt"], before["altFt"] - 500)

    with check(
        report,
        "F4.2",
        "staticLeakCabin FL350/264: ALT ≈ −891 ft, IAS ≈ 252.6 kt",
    ):
        step_seconds(page, 29)
        r = readings(page)
        expect_near("ALT hatası", r["altFt"] - r["trueAltFt"], -891, 15)
        expect_near("IAS", r["iasKt"], 252.6, 0.5)
        expect_near("VSI oturdu", r["vsiFpm"], 0, 10)


def scenario_pitot_heat_fail(page: Page, report: Report) -> None:
    with check(
        report,
        "F5.1",
        "pitotHeatFail + buzlanma: 50 s'de giriş buzlandı, IAS düşüyor",
    ):
        reset_lab(page)
        set_fault(page, "pitotHeatFail", True)
        set_switch(page, "icing", True)
        step_seconds(page, 50)
        r = readings(page)
        expect_gt("buz birikimi", r["iceS"], 45)
        expect_lt("IAS", r["iasKt"], 200)
        expect_true("giriş tıkalı", r["pitotInletBlocked"], r["pitotInletBlocked"])
        expect_near("ALT doğru", r["altFt"], r["trueAltFt"], 1)

    with check(
        report,
        "F5.2",
        "pitotHeatFail + buzlanma: 90 s'de drenaj donar, IAS ≈ 0, hat donmuş",
    ):
        step_seconds(page, 45)
        r = readings(page)
        expect_near("buz", r["iceS"], 90, 0.5)
        expect_lt("IAS", r["iasKt"], 1)
        expect_near("pitot = statik", r["pPlPa"], r["pSlPa"], 1)
        expect_true("pitotDrainBlocked", r["pitotDrainBlocked"], r["pitotDrainBlocked"])

    with check(
        report,
        "F5.3",
        "pitotHeatFail: drenaj donunca ASI altimetre gibi davranır (tırmanışta artar)",
    ):
        frozen_pa = readings(page)["pPlPa"]
        fill_control(
            page,
            "target-alt",
            38000,
            "() => window.readPitotState().state.flight.targetAltFt === 38000",
        )
        step_seconds(page, 60)
        r = readings(page)
        expect_gt("IAS tırmandı", r["iasKt"], 50)
        expect_near("ALT = gerçek", r["altFt"], r["trueAltFt"], 1)
        expect_near("hat donmuş kaldı", r["pPlPa"], frozen_pa, 1)

    with check(
        report,
        "F5.4",
        "Pitot ısıtma anahtarı arızalı devrede buz çözmez (10 s)",
    ):
        ice_before = readings(page)["iceS"]
        set_switch(page, "pitot-heat", False)
        step_seconds(page, 10)
        r = readings(page)
        expect_near("buz sabit", r["iceS"], ice_before, 0.5)
        expect_true("hat hâlâ donmuş", r["pitotDrainBlocked"], r["pitotDrainBlocked"])

    with check(
        report,
        "F5.5",
        "Isıtma geç çalıştırılınca buz 20 s'de çözülür, IAS normale döner",
    ):
        set_fault(page, "pitotHeatFail", False)
        step_seconds(page, 10)
        expect_near("buz kalıcı", readings(page)["iceS"], 90, 0.5)
        set_switch(page, "pitot-heat", True)
        step_seconds(page, 20)
        r = readings(page)
        expect_near("buz çözüldü", r["iceS"], 0, 0.5)
        expect_near("IAS normal", r["iasKt"], r["trueCasKt"], 0.5)
        expect_true("tıkanma yok", not r["pitotBlocked"], r["pitotBlocked"])


def scenario_icing_with_heat(page: Page, report: Report) -> None:
    with check(
        report,
        "F6.1",
        "Pitot ısıtma açık + buzlanma 120 s: tıkanma yok",
    ):
        reset_lab(page)
        set_switch(page, "icing", True)
        step_seconds(page, 120)
        r = readings(page)
        expect_near("buz", r["iceS"], 0, 0.01)
        expect_near("IAS", r["iasKt"], 264, 0.5)
        expect_true("tıkanma yok", not r["pitotBlocked"], r["pitotBlocked"])


def scenario_controls(page: Page, report: Report) -> None:
    with check(
        report,
        "C1",
        "Uçuş profili düğmeleri tırmanış/alçalma durumunu kurar",
    ):
        reset_lab(page, "tirmanis")
        r = readings(page)
        expect_near("tırmanış irtifası", r["trueAltFt"], 5000, 0.5)
        expect_near("tırmanış CAS", r["trueCasKt"], 250, 0.01)
        set_profile(page, "alcalma")
        r = readings(page)
        expect_near("alçalma irtifası", r["trueAltFt"], 35000, 0.5)
        expect_near("alçalma CAS", r["trueCasKt"], 264, 0.01)

    with check(report, "C2", "Hedef irtifa sürgüsü tırmanışı/alçalmayı başlatır"):
        set_profile(page, "seyir")
        fill_control(
            page,
            "target-alt",
            30000,
            "() => window.readPitotState().state.flight.targetAltFt === 30000",
        )
        step_seconds(page, 10)
        r = readings(page)
        # Seyirde hedef dikey hız 0 olduğu için motor varsayılan 1 800 ft/min kullanır.
        expect_near("10 s'de alçalma", r["trueAltFt"], 34700, 5)
        expect_near("VSI", r["trueVsFpm"], -1800, 1)

    with check(report, "C3", "Hedef CAS sürgüsü hızı hedefe getirir"):
        reset_lab(page)
        fill_control(
            page,
            "target-cas",
            300,
            "() => window.readPitotState().state.flight.targetCasKt === 300",
        )
        step_seconds(page, 20)
        expect_near("CAS", readings(page)["trueCasKt"], 300, 0.5)

    with check(report, "C4", "Hedef dikey hız sürgüsü tırmanış oranını belirler"):
        set_profile(page, "tirmanis")
        fill_control(
            page,
            "target-vs",
            4000,
            "() => window.readPitotState().state.flight.targetVsFpm === 4000",
        )
        step_seconds(page, 10)
        r = readings(page)
        expect_near("dikey hız", r["trueVsFpm"], 4000, 1)
        expect_near("irtifa", r["trueAltFt"], 5666.7, 1)

    # 10 000 ft düz uçuş: altimetre, QNH, P_msl ve ISA sapması buradan sınanır.
    # Statik hat basıncı her adımda yenilendiği için her kontrol değişimini bir
    # adım izler.
    with check(report, "C4.1", "10 000 ft düz uçuşa otur"):
        fill_control(
            page,
            "target-alt",
            10000,
            "() => window.readPitotState().state.flight.targetAltFt === 10000",
        )
        step_seconds(page, 70)
        r = readings(page)
        expect_near("gerçek irtifa", r["trueAltFt"], 10000, 0.5)
        expect_near("ALT", r["altFt"], 10000, 1)

    with check(
        report,
        "C5",
        "P_msl 1003 hPa + QNH 1013.25 iken 10 000 ft'te altimetre ≈ 10 262 ft",
    ):
        fill_control(
            page,
            "p-msl",
            1003,
            "() => window.readPitotState().state.controls.pMslHpa === 1003",
        )
        step_seconds(page, 10)
        r = readings(page)
        expect_near("ALT", r["altFt"], 10262, 15)
        expect_near("gerçek irtifa", r["trueAltFt"], 10000, 1)

    with check(
        report,
        "C6",
        "QNH 1003 hPa (STD kapalı) altimetreyi 10 000 ft'e getirir",
    ):
        set_switch(page, "std", False)
        fill_control(
            page,
            "qnh",
            1003,
            "() => window.readPitotState().state.controls.qnhHpa === 1003",
        )
        step_seconds(page, 10)
        r = readings(page)
        expect_near("ALT", r["altFt"], 10000, 2)

    with check(
        report,
        "C7",
        "QNH −1/+1 düğmeleri altimetreyi 1 hPa ≈ 26 ft kaydırır",
    ):
        page.click('[data-control="qnh-dec"]')
        wait_until(
            page,
            "() => window.readPitotState().state.controls.qnhHpa === 1002",
            "QNH −1",
        )
        step_seconds(page, 10)
        expect_near("QNH 1002 ALT", readings(page)["altFt"], 9974.3, 2)
        page.click('[data-control="qnh-inc"]')
        wait_until(
            page,
            "() => window.readPitotState().state.controls.qnhHpa === 1003",
            "QNH +1",
        )
        step_seconds(page, 10)
        expect_near("QNH 1003 ALT", readings(page)["altFt"], 10000, 2)

    with check(
        report,
        "C8",
        "STD'ye dönüş ve P_msl 1013 hPa altimetreyi ≈ 10 006 ft yapar",
    ):
        set_switch(page, "std", True)
        step_seconds(page, 10)
        expect_near("STD ile ALT", readings(page)["altFt"], 10262, 15)
        fill_control(
            page,
            "p-msl",
            1013,
            "() => window.readPitotState().state.controls.pMslHpa === 1013",
        )
        step_seconds(page, 10)
        expect_near("ALT", readings(page)["altFt"], 10006.4, 2)

    with check(
        report,
        "C9",
        "ISA sapması −20 °C: altimetre ≈ 10 746 ft, OAT ≈ −24.8 °C",
    ):
        fill_control(
            page,
            "isa-dev",
            -20,
            "() => window.readPitotState().state.flight.isaDevC === -20",
        )
        step_seconds(page, 10)
        r = readings(page)
        expect_near("ALT", r["altFt"], 10746, 15)
        expect_near("OAT", r["oatC"], -24.8, 0.2)
        expect_near("gerçek irtifa", r["trueAltFt"], 10000, 1)

    with check(
        report,
        "C10",
        "ISA sapması +20 °C: altimetre ≈ 9 351 ft",
    ):
        fill_control(
            page,
            "isa-dev",
            20,
            "() => window.readPitotState().state.flight.isaDevC === 20",
        )
        step_seconds(page, 10)
        r = readings(page)
        expect_near("ALT", r["altFt"], 9351, 15)
        expect_near("OAT", r["oatC"], 15.2, 0.2)

    with check(report, "C11", "ISA sapması 0'a dönünce altimetre referansa döner"):
        fill_control(
            page,
            "isa-dev",
            0,
            "() => window.readPitotState().state.flight.isaDevC === 0",
        )
        step_seconds(page, 10)
        r = readings(page)
        expect_near("ALT", r["altFt"], 10006.4, 2)
        expect_near("OAT", r["oatC"], -4.8, 0.2)

    with check(
        report,
        "C12",
        "Alternatif statik FL350/264: ALT ≈ +104 ft, IAS ≈ +1.3 kt",
    ):
        reset_lab(page)
        step_seconds(page, 1)
        set_switch(page, "alt-static", True)
        step_seconds(page, 30)
        r = readings(page)
        expect_near("ALT hatası", r["altFt"] - r["trueAltFt"], 104, 5)
        expect_near("IAS hatası", r["iasKt"] - r["trueCasKt"], 1.27, 0.3)
        expect_true("altStaticActive", r["altStaticActive"], r["altStaticActive"])

    with check(report, "C13", "Sıfırla düğmesi arızaları ve durumu temizler"):
        set_fault(page, "staticLeakCabin", True)
        reset_lab(page)
        result = read(page)
        r = result["readings"]
        expect_lt("simülasyon saati", r["timeS"], 0.5)
        expect_near("IAS", r["iasKt"], 264, 0.5)
        expect_true(
            "arızalar temiz",
            not any(result["state"]["faults"][fault] for fault in FAULT_IDS),
            result["state"]["faults"],
        )
        expect_true(
            "kokpit seçimleri varsayılan",
            result["state"]["controls"]["altStatic"] is False
            and result["state"]["controls"]["icing"] is False,
            result["state"]["controls"],
        )
        expect_true("profil seyir", result["state"]["profileId"] == "seyir", result["state"]["profileId"])

    with check(report, "C14", "×4 hız simülasyonu hızlandırır, duraklatma durdurur"):
        page.click('[data-speed="4"]')
        wait_until(page, "() => window.readPitotState().speed === 4", "×4 hız")
        start = sim_time(page)
        wait_until(
            page,
            f"() => window.readPitotState().readings.timeS > {start + 2}",
            "×4 ilerleme",
            timeout=10000,
        )
        pause(page)
        first = sim_time(page)
        page.wait_for_timeout(400)
        expect_near("duraklatılmış saat", sim_time(page), first, 1e-6)


def scenario_mobile(page: Page, report: Report) -> None:
    with check(
        report,
        "M1",
        "390×844: yatay taşma yok (normal durum)",
    ):
        r = page.evaluate(
            "() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })"
        )
        expect_true(
            f"scrollWidth {r['scroll']} <= innerWidth {r['inner']}",
            r["scroll"] <= r["inner"],
            r,
        )

    with check(
        report,
        "M2",
        "390×844: arıza açıkken de yatay taşma yok",
    ):
        set_fault(page, "staticBlocked", True)
        page.wait_for_timeout(200)
        r = page.evaluate(
            "() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })"
        )
        expect_true(
            f"scrollWidth {r['scroll']} <= innerWidth {r['inner']}",
            r["scroll"] <= r["inner"],
            r,
        )


# ------------------------------------------------------------------ ekran görüntüleri

SHOTS = {
    "desktop": ("desktop-normal.png", "desktop.png"),
    "mobile-390": ("mobile-390-normal.png", "mobile-390.png"),
}


def capture_screenshots(browser: Browser, url: str, out_dir: Path, errors: list[str]) -> None:
    for name, viewport in (
        ("desktop", DESKTOP_VIEWPORT),
        ("mobile-390", MOBILE_VIEWPORT),
    ):
        normal, fault = SHOTS[name]
        context = browser.new_context(viewport=viewport)
        page = context.new_page()
        attach_error_listeners(page, errors)
        open_lab(page, url)
        pause(page)
        page.screenshot(path=str(out_dir / normal), full_page=True)
        set_fault(page, "staticBlocked", True)
        page.wait_for_timeout(250)
        page.screenshot(path=str(out_dir / fault), full_page=True)
        context.close()


# ------------------------------------------------------------------------- akış


def run_checks(browser: Browser, url: str, report: Report, errors: list[str]) -> None:
    context = browser.new_context(viewport=DESKTOP_VIEWPORT)
    page = context.new_page()
    attach_error_listeners(page, errors)
    open_lab(page, url)

    with check(report, "A1", "readPitotState() durum, okumalar ve hızı döndürür"):
        wait_until(
            page,
            "() => { const v = window.readPitotState();"
            " return !!v && !!v.state && !!v.readings && typeof v.speed === 'number'; }",
            "kanca yapısı",
        )
        result = read(page)
        expect_true("5 arıza tanımlı", len(result["state"]["faults"]) == len(FAULT_IDS), result["state"]["faults"])
        expect_true(
            "arıza düğmeleri arayüzde",
            all(
                page.locator(f'[data-fault="{fault}"]').count() == 1
                for fault in FAULT_IDS
            ),
            "eksik düğme",
        )

    with check(report, "A2", "Varsayılan profil seyir: IAS = CAS = 264 kt, ALT 35 000 ft"):
        pause(page)
        r = readings(page)
        expect_near("IAS", r["iasKt"], 264, 0.5)
        expect_near("CAS", r["trueCasKt"], 264, 0.01)
        expect_near("ALT", r["altFt"], 35000, 5)
        expect_near("VSI", r["vsiFpm"], 0, 5)
        expect_true("profil", read(page)["state"]["profileId"] == "seyir", read(page)["state"]["profileId"])

    scenario_pitot_inlet_blocked(page, report)
    scenario_pitot_inlet_drain_blocked(page, report)
    scenario_static_blocked(page, report)
    scenario_static_leak_cabin(page, report)
    scenario_pitot_heat_fail(page, report)
    scenario_icing_with_heat(page, report)
    scenario_controls(page, report)
    context.close()

    mobile = browser.new_context(viewport=MOBILE_VIEWPORT)
    mobile_page = mobile.new_page()
    attach_error_listeners(mobile_page, errors)
    open_lab(mobile_page, url)
    pause(mobile_page)
    scenario_mobile(mobile_page, report)
    mobile.close()

    with check(report, "K1", "Konsol hatası ve sayfa hatası yok"):
        expect_true("konsol/pageerror", not errors, "; ".join(errors[:5]))


def main() -> int:
    parser = argparse.ArgumentParser(description="Pitot-Static Lab tarayıcı kabul testi")
    parser.add_argument(
        "--screenshots",
        metavar="DIR",
        help="Bu dizine dört tam sayfa PNG kaydet (desktop/mobile, normal/arızalı)",
    )
    args = parser.parse_args()

    url = os.environ.get("LAB_URL", DEFAULT_URL)
    executable = os.environ.get("CHROMIUM_PATH") or None
    out_dir = Path(args.screenshots) if args.screenshots else None
    if out_dir is not None:
        out_dir.mkdir(parents=True, exist_ok=True)

    errors: list[str] = []
    report = Report()

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(
                executable_path=executable,
                args=["--no-sandbox"],
            )
            try:
                if out_dir is not None:
                    capture_screenshots(browser, url, out_dir, errors)
                run_checks(browser, url, report, errors)
            finally:
                browser.close()
    except Exception as exc:  # tarayıcı açılmadı ya da sunucu yok
        print(f"HATA: tarayıcı testi çalıştırılamadı: {exc}")
        return 1

    if report.failures:
        print(f"BAŞARISIZ: {len(report.failures)} / {report.total} denetim kaldı")
        for cid, desc, message in report.failures:
            print(f"  [{cid}] {desc}\n        {message}")
        return 1

    shots = ""
    if out_dir is not None:
        files = ", ".join(sorted(path.name for path in out_dir.glob("*.png")))
        shots = f" · PNG: {files}"
    print(f"TAMAM: {report.total} denetim geçti, konsol hatası yok{shots}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

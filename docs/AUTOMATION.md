# Automation: plan and shopping list

From Abdul, Dec 21, 2026. Read the grow room's sensors into the app, send alerts, then control the equipment. Get one room working first, then copy it to the others. The tickets are in Phase 6 of [BACKLOG.md](BACKLOG.md).

## How it works

- **The hub:** a Raspberry Pi running Home Assistant sits in the grow, on Wi-Fi. It reads the sensors and switches the equipment.
- **Grow Log:** shows the readings anywhere, keeps the history, and is where targets are set.
- **The rules run on the hub, not in Grow Log.** Grow Log saves the targets and the hub picks them up. If the internet or the app is down, the room keeps running on the last targets.
- **The hub always calls Grow Log**, never the other way round, so nothing is opened on the home network. Each hub has its own secret key. If the internet drops, it saves its readings and sends them later.
- **Modular:** a room has a list of equipment, each with a type (cooling, heating, dehumidifying, humidifying, lights, fan, pump, doser). Rules say "cool the room", not "turn on AC 2", so one AC or six work the same. With two or more, the second starts only if the first can't keep up, and they take turns going first.

## Phases

**1. Plan and pick hardware.** This document (T141). Buy the hub and the first parts, and test them in one room.

**2. Read, log and alert.** Nothing is switched yet.
- Readings come in by themselves, so daily highs and lows no longer need typing. They're worked out from the readings, not stored.
- VPD is worked out from temp and humidity.
- An alert when a room is outside its targets for a set time, e.g. over 65% humidity for 15 minutes.
- An alert when a hub or sensor stops reporting. Grow Log has to send this one, since a dead hub can't.
- Soil moisture and dry-back, with a warning if a pot stays wet too long.
- CO2, reservoir level, pH and EC readings, a light check, and power use to spot dead equipment.

**3. Control.** One type at a time, easiest and safest first:
1. Lights on a timer, and fans
2. Humidifier, dehumidifier, AC, heater
3. Emptying the dehumidifier's tank
4. Watering by soil moisture
5. pH dosing, then EC dosing

**Later:** SIM card backup, CO2 injection, leak detection with shutoff, soil EC, camera, smoke and heat alerts.

## Safety rules for phase 3

- Every device has an off switch that works by hand, and the app can pause all automation in a room.
- **AC and dehumidifier:** a minimum time on and off, and a gap between the "on" and "off" points, so compressors don't restart too fast.
- **If the hub dies:** every device must end up safe by itself. Lights keep their schedule on the plug, pumps and the heater have a maximum on-time and stay off after a power cut, and fans come on. Test each one by cutting the hub, the Wi-Fi and the power. I couldn't confirm the plug's timers work in Zigbee mode, so use Wi-Fi mode if they don't.
- **Overheating:** above a set temperature the lights go off, with an alert. They come back one at a time.
- **Water and power:** GFCI protection on everything near water, drip loops on cords, and plugs above water level.
- **Heater:** its own thermostat stays on as a hard limit. Heating and cooling never run together.
- **Watering:** a maximum run time, set on the plug itself so it works if the hub crashes, and a minimum gap between waterings. One sensor alone can't start a watering if another disagrees.
- **Dosing:** small doses, wait for mixing, read again, and a daily maximum. Stops if a reading jumps or a probe is overdue for calibration. pH up and pH down never run together, and nutrient parts A and B go in separately with mixing between. Never dose during a flood or while it drains back, and only with circulation running.
- **Pumps:** stop when the tank is too low. On flood tables the level drops during every flood, so set the limit below that.
- **Flood tables:** start with the app suggesting a flood, then automatic. Peat stays wet much longer than coco, so targets and gaps are set per medium. No floods late in the day.
- **Leaks:** if watering is automated, put in at least a leak sensor. The full shutoff can wait.
- **CO2 injection:** needs its own alarm and shutoff that don't depend on our hub. High CO2 can kill people.
- **Smoke:** use a normal certified smoke alarm. Ours only passes the alert on.

## Shopping list, by system

Redone Dec 23, 2026, from Abdul. Automation is one system: the hub, plus add-ons. Every add-on stands alone, with its own parts and its own total, so a grower buys only the ones they want, e.g. water level alone, just to see how full a tank is, without any pump. An add-on that can't work without another says so under **Needs**, and its total leaves that one out, so nothing is counted twice. **Works with** lists the add-ons it can team up with; how they do is in [AUTOMATION-GUIDE.md](AUTOMATION-GUIDE.md), with what each add-on does on its own. A room or a grow is then just a list of add-ons and how many of each, and one hub runs every room its signal reaches.

US prices before tax and shipping, found Dec 21 to 23. **(est.)** means I found no price and it's a guess. Prices change: check the store before buying. Not included: the equipment being controlled (lights, ACs, fans, pumps, heater, humidifier, dehumidifier, chiller) and an electrician.

| Add-on | What it does | Price | Needs |
|---|---|---|---|
| [Tools](#tools-buy-once) | Put the add-ons together | $166 once | |
| [Hub](#1-hub) | Reads every sensor, switches everything, sends it all to Grow Log | $287 once | |
| **Climate** | | | |
| [Temp and humidity](#2-temp-and-humidity) | Reads the air | $15 a spot | |
| [AC control](#3-ac-control) | Turns an AC on and off and sets it, by its remote | $12 an AC | Temp and humidity |
| [Heater control](#4-heater-control) | Turns a heater on and off | $20 a heater | Temp and humidity |
| [Humidifier control](#5-humidifier-control) | Turns a humidifier on and off | $20 a humidifier | Temp and humidity |
| [Dehumidifier control](#6-dehumidifier-control) | Turns a dehumidifier on and off | $82 a dehumidifier | Temp and humidity |
| [VPD control](#7-vpd-control) | Runs the climate by VPD | $0, leaf temp $30 | Temp and humidity, and a climate control |
| [Fan control](#8-fan-control) | Turns fans on and off | $20 a group | |
| [CO2 reading](#9-co2-reading) | Reads CO2 | $130 a room | |
| **Light** | | | |
| [Light control](#10-light-control) | Light safety switch and power check | $20 a light | |
| [Light meter and light leak](#11-light-meter-and-light-leak) | Light at the canopy, and an alert on light during lights off | $33 cheap, $625 accurate, a spot | |
| **Water** | | | |
| [Water level](#12-water-level) | How full a tank is, in % and gallons | $44 a tank | |
| [Reservoir refill](#13-reservoir-refill) | Fills a tank when low, stops when full | $95 a tank | Water level |
| [Pump control](#14-pump-control) | Turns any small pump on and off | $20 a pump | |
| [Flood table watering](#15-flood-table-watering) | Floods a table, stops at its overflow sensor | $35 a table | |
| [Soil moisture](#16-soil-moisture) | Dry-back, to know when to water | $28 a board + $40 a probe | |
| [Dehumidifier emptying](#17-dehumidifier-emptying) | Empties its bucket when nearly full | $83 a bucket | Water level |
| [Leak sensors](#18-leak-sensors) | Alert when water is on the floor | $15 a spot | |
| **Feeding** | | | |
| [pH reading](#19-ph-reading) | Reads a tank's pH and water temp | $217 a tank | |
| [pH dosing](#20-ph-dosing) | Corrects a tank's pH | $205 a tank | pH reading |
| [EC reading](#21-ec-reading) | Reads a tank's EC | $296 a tank, $263 with pH reading | |
| [EC dosing](#22-ec-dosing) | Feeds a tank to its EC | $190 a tank | EC reading, water level |
| [Runoff tracking](#23-runoff-tracking) | Warns of salt building up | $0 | pH and EC reading |
| [Mother reservoir](#24-mother-reservoir) | Mixes for every reservoir from one tank | $786 + $48 a reservoir | Water level, refill, pH and EC reading |
| [Water temp and chilling](#25-water-temp-and-chilling) | Keeps a tank cool | $20 a chiller | A water temp probe |
| **Plant health** | | | |
| [IPM misting](#26-ipm-misting) | Sprays IPM on a schedule, lights off | $228 a tank | Water level |
| [Cameras](#27-cameras) | Live view, time-lapse, a plant knocked over | $35 a camera | |
| **Safety and cost** | | | |
| [Smoke and heat alert](#28-smoke-and-heat-alert) | Phone alert on smoke or a room too hot | $25 a room | Temp and humidity, for heat |
| [Power meter](#29-power-meter) | Power use of big machines, cost per harvest | $100 a panel | |

### Tools (buy once)

Most add-ons plug in. The ones built from small boards (water level, soil moisture, light meter, pH and EC) need a few pins soldered and wires screwed in. Nothing needs mains wiring except the dehumidifier's switch, if it's needed, which an electrician does.

| Item | Price | Where |
|---|---|---|
| Pinecil V2 soldering iron | $26 | Pine64 store |
| USB-C power adapter, 65W PD, for the iron | $20 (est.) | Amazon |
| Solder and flux | $10 (est.) | Amazon |
| Wire stripper and crimper | $20 (est.) | Home Depot or Amazon |
| Multimeter | $25 (est.) | Home Depot or Amazon |
| Jumper wires and lever wire connectors | $15 (est.) | Amazon |
| Small screwdriver set | $15 (est.) | Amazon |
| Step drill bit, for holes in tank lids and boxes | $20 (est.) | Home Depot |
| Thread tape, zip ties, heat shrink | $15 (est.) | Home Depot |
| **Total** | **$166** | |

Also needed, assumed owned: a drill, and a computer to set up the hub. The mother reservoir adds PVC cement and a pipe cutter ($15 est.).

### 1. Hub

A Raspberry Pi running Home Assistant. Every add-on talks to it by radio (Zigbee) or Wi-Fi. It runs the rules itself, and sends the readings and what it switched to Grow Log over the internet. Nothing else is needed to get the data into the app: the rest is software (T142). One hub runs every room its signal reaches; plugs pass the signal along, and a far room needs only another $49 radio.

| Item | Price | Where |
|---|---|---|
| Raspberry Pi 5, 4 GB | $110 | An official Raspberry Pi reseller, e.g. [PiShop](https://www.pishop.us/) or [Adafruit](https://www.adafruit.com/) |
| Official 27W USB-C power supply | $12 | Same store |
| Case with cooler | $16 | Same store |
| 128 GB USB SSD (more reliable than an SD card) | $30 (est.) | Amazon |
| Home Assistant Connect ZBT-2 (Zigbee radio) | $49 | Home Assistant resellers |
| Small battery backup for the hub and router | $70 (est.) | Amazon or Best Buy |
| **Total** | **$287** | |

**Works with:** every add-on. Tools: none. Keep it outside a humid room if the signal reaches.

### 2. Temp and humidity

| Item | Price | Where |
|---|---|---|
| Sonoff SNZB-02P (±0.4°F, ±2%) | $15 each | [Sonoff](https://sonoff.tech/en-us/products/sonoff-zigbee-temperature-and-humidity-sensor-snzb-02p) or Amazon |

Two per room, at canopy height. **Works with:** AC, heater, humidifier and dehumidifier control, VPD control, fan control, light control (lights off when too hot), IPM misting (spray conditions), smoke and heat alert. Tools: none.

### 3. AC control

| Item | Price | Where |
|---|---|---|
| Seeed XIAO Smart IR Mate (sends the AC remote's signal) | $12 each | [RobotShop](https://www.robotshop.com/products/seeedstudio-xiao-smart-ir-mate) |

One per AC, any size with a remote. Never cut an AC's power: use its remote. An AC with Wi-Fi that Home Assistant supports needs nothing. **Needs:** temp and humidity. **Works with:** heater control (never both at once), dehumidifier control, VPD control, light control, IPM misting, power meter. Tools: none.

### 4. Heater control

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4 | $20 | [Shelly](https://www.shelly.com/blogs/documentation/shelly-plug-us-gen4) or Amazon |

Up to 1,400W, so not a 1,500W heater. The heater must start again by itself after a power cut, and its own thermostat stays on as a hard limit. **Needs:** temp and humidity. **Works with:** AC control, VPD control. Tools: none.

### 5. Humidifier control

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4 | $20 | Shelly or Amazon |

The humidifier must start again by itself after a power cut. **Needs:** temp and humidity. **Works with:** dehumidifier control (never both at once), VPD control, water level (its tank). Tools: none.

### 6. Dehumidifier control

| Item | Price | Where |
|---|---|---|
| Shelly 1PM Gen4 UL | $30 | [Shelly](https://us.shelly.com/products/shelly-1pm-ul) |
| Packard C230B contactor | $22 | [eBay](https://www.ebay.com/itm/175409524477) |
| Electrical box | $30 (est.) | Home Depot |
| **Total** | **$82** | |

Mains wiring, so an electrician puts it in. A dehumidifier under about 600W may only need a smart plug rated for motors ($20): check the plug's motor rating first. Better still, check for its own humidistat or remote. It must start again by itself after a power cut. **Needs:** temp and humidity. **Works with:** humidifier control, AC control, VPD control, dehumidifier emptying, power meter. Tools: none, apart from the electrician's.

### 7. VPD control

No parts: VPD is worked out from the air's temp and humidity, and the climate rules aim for a VPD instead of a fixed humidity. Leaves are often a few degrees cooler than the air, so a leaf temp sensor makes it more accurate.

| Item | Price | Where |
|---|---|---|
| Leaf temp: MLX90614 infrared sensor on an ESP32 (optional) | $30 (est.) | Amazon |

**Needs:** temp and humidity, and at least one of AC, heater, humidifier or dehumidifier control. **Works with:** light control (other targets with the lights off). Tools: soldering iron, for the leaf sensor.

### 8. Fan control

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4, per group of fans on a power strip | $20 each | Shelly or Amazon |

About 3A (360W) per group. Two groups or more, so one failed plug doesn't stop them all. Also for an intake or exhaust fan. **Works with:** temp and humidity, CO2 reading (fresh air when low), IPM misting (fans off while spraying), light control. Tools: none.

### 9. CO2 reading

| Item | Price | Where |
|---|---|---|
| Apollo AIR-1 with CO2 sensor | $130 | [Local Smart Home Guide](https://localsmarthomeguide.com/products/apollo-air-1/) |

Readings only. In a nearly sealed room the plants can use up the CO2 with the lights on, so it's worth more there. Adding CO2 needs its own alarm and shutoff (see the safety rules). **Works with:** fan control, light control. Tools: none.

### 10. Light control

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4, one per light | $20 each | Shelly or Amazon |

Up to 1,400W per plug, straight into the wall, never into a power strip. A light with its own schedule and sunrise and sunset dimming (e.g. AC Infinity IONFRAME EVO) keeps it: the plug is the safety switch (off when too hot) and the power check, so the app knows a light that didn't come on. A light without one runs on the plug's schedule. On 240V, or for many lights, a 4-light controller with a plug on its trigger cord ($145) takes its place. **Works with:** temp and humidity, light meter and light leak, AC control, VPD control, IPM misting (sprays only with the lights off), power meter. Tools: none.

### 11. Light meter and light leak

Two kinds, and the light leak check works with either: during lights off, any light above a set level gives an alert. With the lights on, it shows the light at the canopy (PPFD), and DLI is worked out from it (T38).

| Item | Price | Where |
|---|---|---|
| **Cheap:** AS7341 light sensor | $15 (est.) | Amazon or Adafruit |
| ESP32 board and power supply | $18 (est.) | Amazon |
| **Cheap total, per spot** | **$33** | |
| **Accurate:** Apogee SQ-522 quantum sensor | $625 | [Apogee](https://www.apogeeinstruments.com/sq-522-ss-modbus-digital-output-full-spectrum-quantum-sensor/) |

The cheap one is rough until checked against an accurate one: borrow or rent an Apogee once. For the light leak check alone, the cheap one is enough. **Works with:** light control (knows when it's lights off), cameras (their night vision can set it off: point them away). Tools: soldering iron.

### 12. Water level

An ultrasonic sensor above the water: how full the tank is in %, and in gallons from the tank's size. It can't read the top inch or so under the sensor.

| Item | Price | Where |
|---|---|---|
| DFRobot A02YYUW waterproof ultrasonic sensor | $16 | [DFRobot](https://www.dfrobot.com/product-1935.html) |
| ESP32 board | $10 (est.) | Amazon |
| 5V USB power supply | $8 (est.) | Amazon |
| Small waterproof box | $10 (est.) | Amazon |
| **Total, per tank** | **$44** | |

Works alone, just to watch a tank. **Works with:** reservoir refill, dehumidifier emptying, flood table watering and pump control (stop on an empty tank), IPM misting, EC dosing (knows the volume), mother reservoir, runoff tracking, humidifier control. Tools: soldering iron (maybe), drill and step bit.

### 13. Reservoir refill

Opens a water valve when the tank is low and closes it when full. A float valve in the tank is the backstop: it closes by itself if the hub fails, so the tank can never overflow.

| Item | Price | Where |
|---|---|---|
| 3/4" brass solenoid valve, 12V, closed without power | $33 | [eBay](https://www.ebay.com/itm/120937421000) |
| 12V 2A power supply for the valve | $10 (est.) | Amazon |
| Shelly Plug US Gen4 to switch the power supply | $20 | Shelly or Amazon |
| Kerick mini float valve (backstop) | $12 | [Zoro](https://zoro.com/kerick-float-valve-and-float-with-fixed-arm-m252/i/G1406833) |
| Hose, hose thread adapters and fittings | $20 (est.) | Home Depot |
| **Total, per tank** | **$95** | |

The valve has pipe thread, not hose thread, so it needs adapters. Fed from tap or RO water. **Needs:** water level. **Works with:** leak sensors, EC dosing and pH dosing (dose after a refill), mother reservoir. Tools: thread tape, drill and step bit.

### 14. Pump control

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4 | $20 each | Shelly or Amazon |

For any small pump up to about 3A (360W): circulation, transfer, air pumps. A bigger motor needs the dehumidifier's switch. Each pump gets a longest run time set on the plug itself. **Works with:** water level (stop on empty), leak sensors, pH and EC dosing (dose only while it circulates). Tools: none.

### 15. Flood table watering

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4 for the fill pump | $20 | Shelly or Amazon |
| Sonoff SNZB-05P overflow sensor | $15 (est.) | Amazon |
| **Total, per table** | **$35** | |

The overflow sensor stops the pump at once, and the table's overflow drain stays in place. **Works with:** soil moisture (flood at the dry-back target), water level (stop on an empty reservoir; water used per flood), leak sensors, pH and EC dosing (never dose during a flood), runoff tracking, IPM misting (water first). Tools: none.

### 16. Soil moisture

| Item | Price | Where |
|---|---|---|
| ESP32 board with RS485 adapter | $20 (est.) | Amazon |
| Power supply | $8 (est.) | Amazon |
| THC-S soil probe (moisture, temp, EC), up to about 4 a board | $40 each (est.) | Amazon or AliExpress |

**$28 a board + $40 a probe.** Two probes per table. Set each probe up on its own first, since they often come with the same address. **Works with:** flood table watering, runoff tracking. Tools: soldering iron, wire stripper, screwdriver.

### 17. Dehumidifier emptying

When the bucket reaches e.g. 80%, the pump starts; at 5%, it stops (T191).

| Item | Price | Where |
|---|---|---|
| Small submersible utility pump, e.g. Superior Pump 91016 | $53 | [Home Depot](https://homedepot.com/p/Superior-Pump-1-6-HP-Submersible-Thermoplastic-Oil-Free-Utility-Pump-91016/314147900) |
| Shelly Plug US Gen4 for the pump | $20 | Shelly or Amazon |
| Hose to a drain | $10 (est.) | Home Depot |
| **Total, per bucket** | **$83** | |

**Needs:** water level, on the bucket. Without it: a condensate pump with its own float, e.g. Little Giant VCMA-15ULS ($67 at [Walmart](https://www.walmart.com/c/kp/vcma-15ul)), empties itself, and on a Shelly plug ($20) the app still sees it run. Check first whether the dehumidifier has a drain outlet. **Works with:** dehumidifier control (stop it if the bucket can't empty), leak sensors. Tools: drill and step bit.

### 18. Leak sensors

| Item | Price | Where |
|---|---|---|
| Sonoff SNZB-05P water leak sensor | $15 each (est.) | Amazon |

Under every tank, pump and valve. **Works with:** every pump and valve (all stop on a leak), urgent alerts. Tools: none.

### 19. pH reading

| Item | Price | Where |
|---|---|---|
| Atlas EZO pH circuit | $46 | [Atlas Scientific](https://atlas-scientific.com/shop/) |
| Atlas isolated carrier board | $33 | [Atlas Scientific](https://atlas-scientific.com/carrier-boards/electrically-isolated-ezo-carrier-board-gen-2/) |
| Lab-grade pH probe | $80 (est.) | Atlas Scientific |
| Water temp probe (pH changes with temperature) | $15 (est.) | Atlas Scientific or Amazon |
| ESP32 board and power supply | $18 (est.) | Amazon |
| Calibration liquids | $25 (est.) | Atlas Scientific |
| **Total, per tank** | **$217** | |

Works alone, just to watch pH and water temp. The app reminds you when the probe is due for calibration. **Works with:** pH dosing, EC reading (shares its board, power and temp probe), runoff tracking, mother reservoir, water temp and chilling. Tools: soldering iron, screwdriver.

### 20. pH dosing

| Item | Price | Where |
|---|---|---|
| Atlas EZO-PMP dosing pump, pH down | $95 | [RobotShop](https://www.robotshop.com/products/atlas-scientific-ezo-pmp-embedded-dosing-pump-blue) |
| Atlas EZO-PMP dosing pump, pH up | $95 | RobotShop |
| Pump power supply and tubing | $15 (est.) | Amazon |
| **Total, per tank** | **$205** | |

One direction only: $110. Up to 105 mL a minute. **Needs:** pH reading. **Works with:** pump control (dose only while it circulates), flood table watering (never during a flood), reservoir refill, water level. Tools: screwdriver.

### 21. EC reading

| Item | Price | Where |
|---|---|---|
| Atlas K 1.0 conductivity kit (probe, circuit, calibration liquid) | $230 | [RobotShop](https://www.robotshop.com/products/atlas-scientific-conductivity-sensor-k-10-kit) |
| Atlas isolated carrier board | $33 | Atlas Scientific |
| ESP32 board and power supply (not needed with pH reading) | $18 (est.) | Amazon |
| Water temp probe (not needed with pH reading) | $15 (est.) | Atlas Scientific or Amazon |
| **Total, per tank** | **$296, or $263 next to pH reading** | |

**Works with:** EC dosing, pH reading, runoff tracking, mother reservoir. Tools: soldering iron, screwdriver.

### 22. EC dosing

| Item | Price | Where |
|---|---|---|
| 2 Atlas EZO-PMP dosing pumps (e.g. Core, and Grow or Bloom) | $190 | RobotShop |

**$190 a tank**, and $95 for each extra product. A powder nutrient (e.g. Athena Pro) is mixed into liquid concentrates first. To feed the right amount, it needs the water's volume. **Needs:** EC reading, water level. **Works with:** pH dosing (pH after feeding), pump control, reservoir refill, flood table watering. Tools: screwdriver.

### 23. Runoff tracking

No parts of its own. The app asks which watering system a room uses (T192):

- **Recirculating (ebb and flow, DWC):** the water comes back to the same reservoir, so its pH and EC are the runoff. The app logs how far EC drops each watering, and warns when the drop keeps shrinking over several refills, e.g. 3.0 to 2.5 after one fill but 3.0 to 2.8 a few fills later. That can mean salt building up in the medium, but plant size, stage, how much they drink and temperature move it too, so it's a warning, not proof.
- **Drain to waste:** runoff drains into its own tank, with pH reading, EC reading and water level (so it's emptied before it overflows), never dosing. The feed reservoir has its own reading and dosing. The grower picks which tables drain into which runoff tank. A runoff tank with all three: $524.

**Needs:** pH and EC reading, and water level for a runoff tank. **Works with:** flood table watering, soil moisture (soil EC). Tools: none.

### 24. Mother reservoir

One mother tank mixes for several reservoirs, one per table (T194). When a reservoir reads low, the mother fills with water, doses each nutrient one at a time with mixing between, in the maker's order (Athena's still to confirm from the handbook in `docs/`), checks pH and EC, then pumps the mix through a manifold: a pipe with a valve on the line to each reservoir, only the low one opened. A last valve sends the water back into the mother, which is how it mixes. It can also send a small batch, e.g. 2 or 3 gallons with pH up or down, to a reservoir that drifted, once the mother is empty and the reservoir has room.

**The mother tank, once:**

| Item | Price | Where |
|---|---|---|
| 50-gallon tank with lid | $80 (est.) | Home Depot or a hydro store |
| One pump for mixing and sending, e.g. Superior Pump 91016, and its Shelly plug | $73 | [Home Depot](https://homedepot.com/p/Superior-Pump-1-6-HP-Submersible-Thermoplastic-Oil-Free-Utility-Pump-91016/314147900) |
| Manifold: PVC pipe, fittings, a hand shutoff valve per line | $40 (est.) | Home Depot |
| Mixing return valve, 3/4" 12V, closed without power | $33 | [eBay](https://www.ebay.com/itm/120937421000) |
| Valve controller: ESP32 with an 8-relay board (up to 7 reservoirs) | $25 (est.) | Amazon |
| 12V 5A power supply for the valves | $15 (est.) | Amazon |
| 5 Atlas dosing pumps: Balance, Core, Grow or Bloom, CalMag, pH down | $475 | [RobotShop](https://www.robotshop.com/products/atlas-scientific-ezo-pmp-embedded-dosing-pump-blue) |
| Pump power supply, tubing, jugs for the concentrates | $45 (est.) | Amazon |
| **Total, once** | **$786** | |

**Each reservoir it feeds:**

| Item | Price | Where |
|---|---|---|
| Valve on its manifold line, 3/4" 12V, closed without power | $33 | [eBay](https://www.ebay.com/itm/120937421000) |
| Tubing from the manifold | $15 (est.) | Home Depot |
| **Total, per reservoir** | **$48** | |

**Needs:** on the mother, water level, reservoir refill, pH reading and EC reading. On each reservoir, water level. **Works with:** pH and EC reading on each reservoir (to see it drift), pH dosing on a reservoir (faster pH fixes), leak sensors, runoff tracking. With everything it needs: $1,405 once, plus $92 a reservoir, or $572 with pH and EC reading on each. Tools: as pH reading, plus PVC cement and a pipe cutter.

### 25. Water temp and chilling

The water temp comes from pH reading's temp probe, or a $15 probe on its own. A chiller keeps the tank cool, switched like a heater.

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4, for the chiller | $20 | Shelly or Amazon |

The chiller itself isn't priced. Check its watts against the plug's motor rating first. **Needs:** a water temp probe (pH reading's, or its own). **Works with:** pH reading, water level (never run it dry), power meter. Tools: none.

### 26. IPM misting

Each product gets its own tank, pump and line of misters, so products never mix. Sprays on the grower's schedule with the lights off, or by hand from the app. Tanks are filled and measured by hand at first; dosing the product by pump is another $95 pump later.

| Item | Price | Where |
|---|---|---|
| 5-gallon food-safe bucket with lid | $10 (est.) | Home Depot |
| 12V diaphragm pump, up to 100 psi | $55 (est.; 80 psi ones from $24) | [VEVOR](https://www.vevor.com/s/12v-diaphragm-sprayer-pump) |
| 12V 5A power supply for the pump | $15 (est.) | Amazon |
| Shelly Plug US Gen4 for the pump's power supply | $20 | Shelly or Amazon |
| Misting kit: nozzles, tubing, fittings, one line | $78 | [DripWorks](https://www.dripworks.com/greenhouse-misting-kit) |
| Inline filter and anti-drip check valves | $15 (est.) | Amazon |
| Small aquarium pump to keep the mix stirred (oils separate) | $15 (est.) | Amazon |
| Shelly Plug US Gen4 for the stirring pump | $20 | Shelly or Amazon |
| **Total, per tank** | **$228** | |

Check the misting kit's pressure rating against the pump's. **Needs:** water level, on each tank, so the pump never runs dry. **Works with:** light control (only with the lights off), flood table watering (water first), AC and dehumidifier control (set the spray conditions, then dry it off), fan control (off while spraying), leak sensors. Tools: drill and step bit, thread tape, a tubing cutter.

### 27. Cameras

Live view and time-lapse in the app, also with the lights off, using night vision (infrared, generally thought fine for plants, and it can be turned off). The hub compares pictures over time and alerts when a plant is knocked over or something big changes. Spotting discoloration with AI is a bonus, not to be relied on. Any number of cameras, each with a room and a name the grower picks (T193).

| Item | Price | Where |
|---|---|---|
| Indoor Wi-Fi camera that works without the maker's cloud (RTSP), e.g. TP-Link Tapo or Reolink | $35 each (est.) | Amazon or Best Buy |

**Works with:** light control (pictures at the same time each day, lights on), light meter and light leak, smoke and heat alert (a picture with the alert). Tools: none.

### 28. Smoke and heat alert

The heat alert uses the temp sensors, e.g. an alert above 95°F. For smoke, keep a normal certified smoke alarm for safety, and add a Zigbee one that sends the alert to the phone through the hub.

| Item | Price | Where |
|---|---|---|
| Zigbee smoke sensor | $25 each (est.) | Amazon |

**Needs:** temp and humidity, for the heat alert. **Works with:** light control and every heater (off on smoke or heat), cameras, urgent alerts (T195). Tools: none.

### 29. Power meter

The plugs already measure everything plugged into them. A meter with clamps in the breaker panel measures what they can't, like an AC switched by its remote or a dehumidifier on its own switch: one told to run but drawing nothing shows up sooner, and the app shows each room's power cost per harvest, e.g. per gram.

| Item | Price | Where |
|---|---|---|
| Shelly Pro EM with clamps (2 circuits), installed by an electrician | $100 (est.) | Shelly or Amazon |

**Works with:** AC and dehumidifier control, water temp and chilling, light control. Tools: none, apart from the electrician's.

### Know before buying

- **Dehumidifier:** first check for its own humidistat or remote connection. Using that avoids cutting power to the compressor, and may save the $82 switch.
- **Hub:** keep it outside the humid room if the signal reaches.
- **When power comes back (decided Dec 22):** the hub picks up control by itself right away, no waiting for Abdul. It goes back to what the schedule and targets say now, not to what was on before: lights stay off if it's their dark period, and missed waterings aren't caught up. AC and dehumidifier wait a few minutes first, so their compressors aren't restarted too soon.
- **After a power cut:** a dehumidifier, heater or humidifier only works on a switch if it starts again by itself when power comes back. Test it: unplug it while it runs, then plug it in. If it stays off, it can't be controlled this way.
- **LED lights and switches:** LEDs pull a short burst when they turn on, and I found no figure for it on 800W lights. The 4-light controllers were made for older HID lights. Ask the light's maker before buying the switch.
- **AC:** use its remote signal, never cut its power. The hub can't be sure the AC heard it, so alert if the temperature doesn't fall.
- **Soil probes:** I found no accuracy figures for the THC-S. Dry-back needs the change over time, so it should be enough once calibrated, and again after changing medium. The METER Teros 12 ($271, about ±3%) is the accurate upgrade, and the one for trusting soil EC.
- **CO2:** turn off the sensor's automatic calibration if CO2 is ever added, since it expects fresh air regularly.
- **Light meter:** the accurate one, an Apogee SQ-522, is about $625. Borrow or rent one once to calibrate the cheap one.
- **Water used per watering:** worked out from the drop in tank level, so no flow meter is needed. On flood tables, measure only after the water has drained back.
- **Not included:** the lights, ACs, fans, pumps and dehumidifiers themselves, and a small battery backup for the hub and router (about $70 est.).

### Abdul's flower room

From Dec 21: 4 lights of 800W, 2 circulation pumps, 2 pumps that fill the flood tables, 6 fans, a VEVOR 125-pint dehumidifier (125 is at saturation; listings say about 60 pints a day at AHAM test conditions, model OL60D, 575W and 5A on its label, starts again by itself when power comes back), a small heater of about 600W and a small humidifier (both start again by themselves when power comes back, Abdul, Dec 23), a Whynter ARC-1230WN portable AC (12,000 BTU SACC, 1,298W, has a remote and Wi-Fi). Two 50-gallon reservoirs (confirmed Dec 22). Peat now, maybe coco later. Athena Pro. 2 flood tables, each fed by its own reservoir.
- **Lights:** on 120V, on two power strip timers today (probably BN-LINK), 2 lights on each. At full power the four draw about 27A, about 13.5A per strip. Each strip is on its own 20A breaker (limit 16A), believed to have nothing else on it, which leaves about 2.5A spare. Confirm once: switch off each breaker and check only its two lights go out. The plugs replace the timers: each goes straight into a wall outlet, never into a power strip.
- **Dehumidifier:** the VEVOR OL60D is 575W (5A, 5.9A at most), less than the 830W guessed before. That may be small enough for a plain smart plug rated for motors instead of the $82 switch: check the plug's motor rating before buying.
- **AC:** Whynter ARC-1230WN, chosen Dec 22 over the ARC-14S (9,500 BTU SACC). About 12,000 BTU SACC is the most a consumer portable gets. At full power the lights make about 10,900 BTU an hour and the dehumidifier about 2,000, so about 12,900 before fans and pumps: still more than it cools, so a second, smaller AC is needed, as Abdul already prefers. At 1,298W (about 11A) it needs its own circuit: it has one, a 20A breaker (limit 16A).
- **Any AC, not just this one:** the app should control any AC through whatever the hub can reach: an IR remote sender for any AC with a remote, or its Wi-Fi where Home Assistant supports it (the ARC-1230WN uses the NetHome Plus app). The ARC-1230WN is only the one used for testing.
- **Flood tables:** the overflow sensors matter most here, since a pump that stays on floods the room. Each fill plug also gets its own time limit, and the table's overflow drain stays in place.
- **pH target:** Athena's chart gives peat a slightly higher range than coco (about 5.9 to 6.2 against 5.5 to 5.8 in one version). Versions differ, so set it from the current chart, and make it a setting per medium.
- **Air (Abdul, Dec 23):** the flower room is nearly sealed: no exhaust or carbon filter. It's one of two bedrooms across a hall from each other, with the doors off and plastic hung in front, not sealed, so some air comes in from the hall. The veg room has an intake fan pulling filtered air from the basement. A nearly sealed room can drop below outdoor CO2 with the lights on, as the plants use it up, so the [CO2 reading](#9-co2-reading) is worth more here than in a vented room. The veg room's intake fan takes a $20 plug if it should be switched.
- **Athena Pro:** a powder, so it has to be mixed into two liquid concentrates before pumps can dose it: Core, and Grow or Bloom. That fits the two EC pumps, with the second one switched from Grow to Bloom. Follow Athena's own instructions for the concentrate. Every extra product dosed needs another $95 pump.

**Suggested order:**
1. Tools, hub, temp and humidity, and light control. Test for a few weeks.
2. Fan control and climate control. VPD control comes free with them.
3. Water level and leak sensors.
4. Dehumidifier emptying and reservoir refill.
5. Flood table watering and soil moisture. Overflow sensors must work before a fill pump is automated.
6. Cameras, smoke and heat alert, and light leak.
7. pH, then EC, one reservoir first. Dosing only once its readings have matched a hand meter for a few weeks.
8. IPM misting goes in the veg room, not the flower room (Abdul, Dec 23).

### More rooms

One hub can run several rooms if the radio signal reaches them. A second room then only needs sensors and switches, not another hub.

## What it needs in the app

The tickets are T141 to T149 in the backlog.

Watch out for:
- **Database cost:** a reading every minute from many sensors fills the database and keeps it awake all day. Send every 5 minutes and check Neon's limits first. The app's rule is that readings are never deleted, so decide before building whether old ones may be thinned out, e.g. by keeping each day's real low and high.
- **Where a reading belongs:** today it's only a room (later a reservoir). Soil probes need a table or zone, two sensors in one room need their own ID, and soil moisture, tank level and light have no column yet. Hub readings need their own source.
- **Equipment log:** switches and doses aren't batch events, so they get their own log. Probe calibrations go there too, with reminders.
- **Flips:** a light schedule changed to 12/12 never logs a flip by itself. The app may offer to.
- **Watering by hand:** hand and automatic waterings share one history (T117 and T23).
- **Day and night:** humidity often jumps just after lights off, so targets change gradually.
- **Offline alert:** needs a check every few minutes. Vercel's free plan may not run one that often.
- **AC Infinity (T37):** I found no official way in, only unofficial projects. Don't build this on it.

## Still to decide

1. **Abdul's room:** decided Dec 23: Abdul already has a second AC. Power isn't a limit: there's plenty, and circuits can be added (Abdul, Dec 23). (The heater and humidifier start again by themselves after a power cut: Abdul, Dec 23.)
2. **IPM misting:** a small tank that fills, doses IPM, mixes, then sprays through misters above the canopy, on the same pump parts as watering. Misting in flower risks bud rot, but the app doesn't stop it at flip: each schedule has an end the grower sets ("until this day"), or none, since some spray into flower on purpose, e.g. foliar feeds (Abdul, Dec 23: it's up to the grower, not the app). What goes in the tank (Abdul, Dec 23): Athena IPM, Dr. Zymes and ZeroTol (heard as "Zerotral" on a call: confirm the name). Each product gets its own tank, never mixed (Abdul, Dec 23), and best its own line of misters, so the parts list needs a tank, pump and mister line per product. At the least, each gets its own tank: if they share one set of misters, a fourth tank of clean water flushes the lines for a set time before switching to another product, so products never mix in the lines. When it sprays (Abdul, Dec 23): on a schedule the grower sets, by itself, and also started by hand from the app. The schedule is the must-have. Athena's Handbook (Metric, V20) only covers one spray, IPW (Integrated Plant Wash, a leaf wash of citric acid and horticultural oils, all stages): 24 mL/L twice a week, or 32 mL/L three times a week, in RO water. Its rules shape the timing: water the substrate fully first, spray only while the grow lights are off, at about 22 °C and 55 to 65% humidity, and leave 3 to 4 hours to dry before they come on. So a spray schedule is tied to the room's light schedule, and can run a watering and set the AC and dehumidifier first. Athena's IPM Book (V19) has the rest, read Dec 23:
  - **Athena IPM** (peppermint and cinnamon oil, citric acid; contact kill): rated against foliar pests (mites, thrips, aphids, whiteflies, fungus gnats) and powdery mildew, 0 against botrytis, pythium, fusarium and septoria. Its charts run from veg week 1 to flower week 3: 90 mL/gal twice a week to prevent, 120 three times a week with some pests, and for an infestation a pattern of days, e.g. 2 days on and 1 off over 9 days (spider mites, powdery mildew) or 1 on and 2 off over 14 days (whiteflies). Same rules as IPW: water the substrate first, lights off, about 72 °F and 55 to 65%, 3 to 4 hours to dry. It must not run through irrigation lines (a drench is by sump pump and hose).
  - **Mixing:** Athena IPM and Athena Stack (kelp, 7 mL/gal) are a tested tank mix, so those two can share a tank. Sulfur is sprayed every 14 days, and always 7 days apart from IPM. Otherwise "not all products mix": jar test first.
  - **Rotation:** pick the fewest products that cover the pests found by scouting, and rotate modes of action. Its example week mixes IPM, sulfur and beneficial insects.
  - **For the app:** a schedule needs times per week, patterns like 2 on and 1 off, a start and end week (veg week 1 to flower week 3 for IPM), and gaps between products (sulfur 7 days from IPM). Sulfur is a wettable powder and leaves a residue, so it may clog misters: check before putting it on one.
  - **Recommendation (Dec 23, to discuss):** Dr. Zymes isn't in the book. As far as I know it's also a contact spray for powdery mildew and soft-bodied pests, the same job as Athena IPM, so it's the one to drop if one goes. ZeroTol (peroxide) covers what Athena IPM doesn't, like botrytis and other pathogens, so keep it. Sulfur every 14 days adds the different mode of action the book asks for. Proposed third product: a Bacillus biological (B. subtilis or B. amyloliquefaciens, which the book rates against powdery mildew and botrytis, foliar and roots), since it's a living mode of action and covers botrytis, Athena IPM's gap. Proposed preventive week, lights off, veg week 1 to flower week 3: Mon Athena IPM 90 mL/gal, Wed Bacillus at its label rate, Thu Athena IPM, Sat ZeroTol at its label rate, keeping 2 days between ZeroTol (peroxide) and the Bacillus since peroxide kills it. Sulfur only for broad or russet mites, as the book's IPM + sulfur plan (each every 14 days, 7 days apart). Scout weekly and switch to the curative patterns if pests show up. Abdul isn't set on ZeroTol either (Dec 23). Simpler option, recommended: two tanks, Athena IPM (Mon and Thu) and the Bacillus (Wed, or Wed and Sat), which together cover foliar pests, powdery mildew and botrytis with two different modes of action. ZeroTol then comes off the schedule, since its peroxide kills the Bacillus, and stays on the shelf for a by-hand knockdown or for cleaning tanks and lines. Decided (Abdul, Dec 23): the two-tank plan. Which products to keep, from Athena's handbook, is still to do once Abdul sends the PDF.

## Where the prices come from

- Raspberry Pi: https://certi.news/en/article/19294
- Home Assistant Green: https://windowsforum.com/news/home-assistant-green-at-199-can-cost-less-than-a-raspberry-pi-setup.445967/
- ZBT-2: https://www.cnx-software.com/2025/11/20/home-assistant-connect-zbt-2-zigbee-thread-usb-adapter/
- Shelly plug: https://www.shelly.com/blogs/documentation/shelly-plug-us-gen4
- Shelly 1PM: https://us.shelly.com/products/shelly-1pm-ul
- Contactor: https://www.ebay.com/itm/175409524477
- Sonoff sensor: https://sonoff.tech/en-us/products/sonoff-zigbee-temperature-and-humidity-sensor-snzb-02p
- IR Mate: https://www.robotshop.com/products/seeedstudio-xiao-smart-ir-mate
- Apollo AIR-1: https://localsmarthomeguide.com/products/apollo-air-1/
- THC-S: https://github.com/crogers2287/soilsensor
- Teros 12: https://metergroup.com/products/teros-12/
- Tank level: https://www.dfrobot.com/product-1935.html
- Atlas pH circuit and EC circuit: https://atlas-scientific.com/shop/
- Atlas dosing pump: https://www.robotshop.com/products/atlas-scientific-ezo-pmp-embedded-dosing-pump-blue
- 4-light controllers: https://growace.com/collections/ltl-controls-light-controller and https://www.nehydro.com/autopilot-hid-controller-4x-4000w-30a/
- 800W light amps: https://cdn.shopify.com/s/files/1/0075/3975/3045/files/AK800-Spec-Page.pdf
- Whynter ARC-1230WN: https://www.globalindustrial.com/p/-arc-1230wn-portable-air-conditioner-dehumidifier-dual-hose-cooling-14000-btu-115v-white
- Dehumidifier watts: https://www.amazon.com/Airecoler-Commercial-Dehumidifier-Industrial-Restoration/dp/B0CVS5G92Z
- Atlas isolated board: https://atlas-scientific.com/carrier-boards/electrically-isolated-ezo-carrier-board-gen-2/
- Atlas EC kit: https://www.robotshop.com/products/atlas-scientific-conductivity-sensor-k-10-kit
- Athena pH: https://cdn.shopify.com/s/files/1/0075/3975/3045/files/Feed_Schedule_-_Athena_-_Pro.pdf
- Apogee: https://www.apogeeinstruments.com/sq-522-ss-modbus-digital-output-full-spectrum-quantum-sensor/

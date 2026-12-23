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

Best value, not the cheapest. US prices found Dec 21, 2026, before tax and shipping. **(est.)** means I found no price and it's a guess. Buy the hub once, then only the systems you want. If you go over a system's limit, add another one.

**How the limits work:** equipment that runs for hours should use at most 80% of what a circuit is rated for: 12A on a 15A circuit, 16A on a 20A, 24A on a 30A. Amps = watts ÷ volts. Everything else on the same breaker counts too.

| System | Price | Up to |
|---|---|---|
| **Hub** (needed first) | $217 | One grow. Several rooms if the signal reaches |
| **Lights, 120V** | $20 a light | 1 light per plug, 1,400W (12A). For 800W lights: 1 per 15A circuit, 2 per 20A circuit |
| **Lights, 240V or many** | $145 | 4 lights of 1,000W, 4,000W in all, on its own circuit. The breaker must match the controller's plug and manual. On 120V only 3 lights of 800W |
| **Light check** | $20 (est.) | 1 room. Needed with the 4-light controller |
| **Temp and humidity** | $15 a spot | 1 spot. Use 2 per room, at canopy height |
| **Fans** | $20 a group | Several small fans on one power strip, about 3A (360W) in all, switched together |
| **Small pump** | $20 a pump | 1 pump, about 3A (360W) |
| **Humidifier or small heater** | $20 each | 1 device. Heater up to 1,400W, so not a 1,500W one |
| **Dehumidifier or other big motor** | $82 each, plus an electrician | 1 circuit, 24A |
| **AC with a remote** | $12 each | 1 AC of any size, since it only sends the remote's signal |
| **Leak or overflow** | $15 a spot (est.) | 1 spot |
| **Tank level** | $44 a tank | 1 tank, up to about 14 feet deep. Can't read the top inch or so under the sensor |
| **Soil moisture** | $28 a board + $40 a probe | About 4 probes on one board. Use 2 per table |
| **pH reading** | $217 a tank | 1 tank, water temp included |
| **pH dosing** | $110 for one direction, $95 for the second | 1 tank, up to 105 ml a minute. Needs pH reading |
| **EC reading** | $263 a tank | 1 tank |
| **EC dosing** | $190 a tank | 1 tank, a two-part nutrient (2 pumps). Needs EC reading |
| **CO2 reading** | $130 a room | 1 room, readings only |
| **Light meter (PAR)** | $33 a spot | 1 spot, rough until calibrated |

The 3A limits for fans and pumps are my own safe limit, since the plug's maker only gives a rating for loads without a motor. A bigger motor needs the $82 switch.

**Smallest start: about $272.** The hub, 2 light plugs (2 lights) and 1 temp and humidity sensor.

### Parts in each system

- **Hub:** Raspberry Pi 5 4 GB ($110), 27W power supply ($12), case and cooler ($16), 128 GB USB SSD ($30 est.), Home Assistant Connect ZBT-2 radio ($49).
- **Lights 120V, fans, pumps, humidifier, heater:** Shelly Plug US Gen4 ($20). It measures the power of what's plugged into it, so the app can see that it didn't turn on, or didn't turn off.
- **Lights 240V or many:** a 4-light controller, LTL Master 4 or Autopilot 4-light (about $96 to $146, counted as $125), with a Shelly plug on its trigger cord ($20). If you already own a controller with a trigger cord, you only need the $20 plug. That plug only measures the trigger, not the lights, so add a light check.
- **Temp and humidity:** Sonoff SNZB-02P (±0.4°F, ±2%).
- **Big motor:** Shelly 1PM Gen4 UL ($30) switching a Packard C230B contactor ($22) in a box ($30 est.). Mains wiring, so have an electrician do it. The Shelly can't measure the machine here, so the app notices a dead dehumidifier by the humidity not falling.
- **AC:** Seeed XIAO Smart IR Mate.
- **Leak or overflow:** Sonoff SNZB-05P.
- **Tank level:** DFRobot A02YYUW ($16), ESP32 board ($10 est.), its power supply ($8 est.), box ($10 est.).
- **Soil moisture:** THC-S probes ($30 to $50 each), ESP32 and RS485 adapter ($20 est.), power supply ($8 est.). Probes often come with the same address, so set them up one at a time.
- **pH reading:** Atlas EZO pH circuit ($46), isolated board ($33), probe ($80 est.), water temp probe ($15 est., since pH and EC change with temperature), ESP32 ($10 est.) and its power supply ($8 est.), calibration liquid ($25 est.).
- **EC reading:** Atlas K 1.0 kit with probe, circuit and calibration liquid ($230), isolated board ($33). Shares the pH reading's board, power and temp probe; add $33 without it.
- **Dosing:** Atlas EZO-PMP pump ($95 each), and one motor power supply and tubing per tank ($15 est., counted with pH dosing).
- **CO2:** Apollo AIR-1 with CO2.
- **Light meter:** AS7341 sensor ($15 est.), ESP32 ($10 est.), power supply ($8 est.).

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

| What | System | Price |
|---|---|---|
| Hub | Hub | $217 |
| 2 temp and humidity spots | 2 sensors | $30 |
| 4 lights on 120V | 4 plugs, one per light | $80 |
| 6 fans | 2 groups of 3, so one failed plug doesn't stop them all | $40 |
| Portable AC | 1 remote sender | $12 |
| Dehumidifier | 1 big motor switch, plus an electrician | $82 |
| Heater and humidifier | 2 plugs | $40 |
| 2 circulation pumps | 2 plugs | $40 |
| 2 fill pumps | 2 plugs and 2 overflow sensors | $70 |
| 2 reservoirs | 2 tank levels | $88 |
| Soil moisture, 2 tables | 1 board and 4 probes | $188 |
| **Room without pH and EC** | | **$887** |
| pH and EC reading, per reservoir | | $480 |
| pH dosing (1 direction) and EC dosing, per reservoir | | $300 |
| **Everything, 1 reservoir dosed** | | **$1,667** |
| **Everything, 2 reservoirs dosed** | | **$2,447** |

- **Lights:** on 120V, on two power strip timers today (probably BN-LINK), 2 lights on each. At full power the four draw about 27A, about 13.5A per strip. Each strip is on its own 20A breaker (limit 16A), believed to have nothing else on it, which leaves about 2.5A spare. Confirm once: switch off each breaker and check only its two lights go out. The plugs replace the timers: each goes straight into a wall outlet, never into a power strip.
- **Dehumidifier:** the VEVOR OL60D is 575W (5A, 5.9A at most), less than the 830W guessed before. That may be small enough for a plain smart plug rated for motors instead of the $82 switch: check the plug's motor rating before buying.
- **AC:** Whynter ARC-1230WN, chosen Dec 22 over the ARC-14S (9,500 BTU SACC). About 12,000 BTU SACC is the most a consumer portable gets. At full power the lights make about 10,900 BTU an hour and the dehumidifier about 2,000, so about 12,900 before fans and pumps: still more than it cools, so a second, smaller AC is needed, as Abdul already prefers. At 1,298W (about 11A) it needs its own circuit: it has one, a 20A breaker (limit 16A).
- **Any AC, not just this one:** the app should control any AC through whatever the hub can reach: an IR remote sender for any AC with a remote, or its Wi-Fi where Home Assistant supports it (the ARC-1230WN uses the NetHome Plus app). The ARC-1230WN is only the one used for testing.
- **Flood tables:** the overflow sensors matter most here, since a pump that stays on floods the room. Each fill plug also gets its own time limit, and the table's overflow drain stays in place.
- **pH target:** Athena's chart gives peat a slightly higher range than coco (about 5.9 to 6.2 against 5.5 to 5.8 in one version). Versions differ, so set it from the current chart, and make it a setting per medium.
- **Athena Pro:** a powder, so it has to be mixed into two liquid concentrates before pumps can dose it: Core, and Grow or Bloom. That fits the two EC pumps, with the second one switched from Grow to Bloom. Follow Athena's own instructions for the concentrate. Every extra product dosed needs another $95 pump.

**Buy in this order:**
1. Hub, 2 sensors, lights: **$327**. Test for a few weeks.
2. AC, fans, heater, humidifier, dehumidifier: $174
3. Tank levels, soil moisture and all pumps: $386. Overflow sensors must work before a fill pump is automated
4. pH and EC reading on one reservoir: $480
5. Dosing on that reservoir, only once its readings have proved right: $300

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

1. **Abdul's room:** the second AC's size. (The heater and humidifier start again by themselves after a power cut: Abdul, Dec 23.)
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

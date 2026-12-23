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

Redone Dec 23, 2026, from Abdul: one list per system, each with its parts, prices and where to buy them, so systems can be bought one at a time. US prices before tax and shipping, found Dec 21 to 23. **(est.)** means I found no price and it's a guess. Prices change: check the store before buying. Power isn't a limit (Abdul, Dec 23: there's plenty, and more circuits can be added), but every big motor or heater still needs its own circuit sized for it.

Every system needs the hub. A system marked **needs** another only works once that one is in. Each system is priced per unit (a tank, a light, a room), so any room, Abdul's or another grower's, is just a list of systems and how many of each (Abdul, Dec 23). One hub runs every room its signal reaches. The "Abdul's room" column is his flower room only.

| System | What it does | Price each | Abdul's room |
|---|---|---|---|
| [Tools](#tools-buy-once) | Put everything together | $166 once | $166 |
| [Hub](#1-hub-the-central-controller) | Reads every sensor, switches everything, sends it all to Grow Log | $287 | $287 |
| [Room sensors](#2-room-sensors) | Temp and humidity | $15 a spot | $30 (2) |
| [Lights](#3-lights) | Light schedule, and lights off if too hot | $20 a light | $80 (4) |
| [Fans](#4-fans) | Fans on and off | $20 a group | $40 (2 groups) |
| [Climate control](#5-climate-control-ac-heater-humidifier-dehumidifier) | AC, heater, humidifier, dehumidifier | $12 to $82 a device | $146 |
| [Reservoir level](#6-reservoir-level) | How full each tank is, in % | $44 a tank | $88 (2) |
| [Reservoir refill](#7-reservoir-refill) | Fills a tank when low, stops when full | $95 a tank | $190 (2) |
| [Flood table watering](#8-flood-table-watering) | Fill pumps and circulation pumps | $35 a table | $110 |
| [Soil moisture](#9-soil-moisture) | Dry-back, to know when to water | $188 for 4 probes | $188 |
| [Dehumidifier emptying](#10-dehumidifier-emptying) | Empties its bucket when nearly full | $127 | $127 |
| [IPM misting](#11-ipm-misting) | Sprays IPM on a schedule, lights off | $272 a tank | $0 (it goes in the veg room) |
| [Leak sensors](#12-leak-sensors) | Alert when water is on the floor | $15 a spot | $60 (4) |
| [pH](#13-ph) | Reads and corrects a reservoir's pH | $217 reading, $205 dosing | $844 (2) |
| [EC](#14-ec) | Reads and feeds a reservoir to its EC | $263 reading, $190 dosing | $906 (2) |
| [CO2](#15-co2-optional) | CO2 reading only | $130 a room | optional |
| [VPD control](#16-vpd-control) | Runs the climate by VPD, worked out from temp and humidity | $0 (leaf temp $30 later) | $0 |
| [Runoff](#17-runoff) | Watches runoff pH and EC for salt buildup | $0 recirculating, $524 a runoff tank | $0 (ebb and flow) |
| [Cameras](#18-cameras) | Live view, time-lapse, a plant knocked over | $35 a camera | $70 (2) |
| [Smoke and heat alert](#19-smoke-and-heat-alert) | Phone alert on smoke or a room too hot | $25 a room | $25 |
| [Power meter](#20-power-meter-later) | Power use of the AC and dehumidifier, cost per harvest | $100 a panel | later |
| [Water temp and chilling](#21-water-temp-and-chilling-later) | Keeps the reservoirs cool | $20 a chiller, plus the chiller | later |
| [Mother reservoir](#22-mother-reservoir-mixing-station) | Mixes and feeds every reservoir from one tank | $1,405 + $587 a reservoir | next room |
| [Light meter and light leak](#23-light-meter-and-light-leak-check) | Alert on light during lights off, and PPFD | $33 cheap, $625 accurate | $33 |
| **Abdul's room without pH, EC, CO2 and the later ones** | | | **$1,640** |
| **With pH and EC on both reservoirs** | | | **$3,390** |

Not included: the lights, ACs, fans, pumps, heater, humidifier and dehumidifier themselves (Abdul already has the second AC, Dec 23), and an electrician.

### Tools (buy once)

Most systems are plug-in. The ones built from small boards (reservoir level, soil moisture, IPM tank level, pH and EC) need a few pins soldered and wires screwed in. Nothing needs mains wiring except the dehumidifier's switch, if it's needed, which an electrician does.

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

Also needed, assumed owned: a drill, and a computer to set up the hub.

### 1. Hub (the central controller)

A Raspberry Pi running Home Assistant. Every sensor and switch talks to it by radio (Zigbee) or Wi-Fi. It runs the rules itself, and sends the readings and what it switched to Grow Log over the internet. Nothing else is needed to get the data into the app: the rest is software (T142).

| Item | Price | Where |
|---|---|---|
| Raspberry Pi 5, 4 GB | $110 | An official Raspberry Pi reseller, e.g. [PiShop](https://www.pishop.us/) or [Adafruit](https://www.adafruit.com/) |
| Official 27W USB-C power supply | $12 | Same store |
| Case with cooler | $16 | Same store |
| 128 GB USB SSD (more reliable than an SD card) | $30 (est.) | Amazon |
| Home Assistant Connect ZBT-2 (Zigbee radio) | $49 | Home Assistant resellers |
| Small battery backup for the hub and router | $70 (est.) | Amazon or Best Buy |
| **Total** | **$287** | |

Tools: none. Keep it outside the humid room if the signal reaches.

### 2. Room sensors

| Item | Price | Where |
|---|---|---|
| Sonoff SNZB-02P temp and humidity (±0.4°F, ±2%) | $15 each | [Sonoff](https://sonoff.tech/en-us/products/sonoff-zigbee-temperature-and-humidity-sensor-snzb-02p) or Amazon |

Two per room at canopy height: **$30**. Tools: none.

### 3. Lights

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4, one per light | $20 each | [Shelly](https://www.shelly.com/blogs/documentation/shelly-plug-us-gen4) or Amazon |

Four lights: **$80**. Abdul's lights are AC Infinity IONFRAME EVOs, which run their own schedule with sunrise and sunset dimming, and come back on with their schedule after a power cut (Abdul, Dec 23). So the light keeps its schedule, and the plug is only the safety switch (lights off when too hot) and the power check, so the app knows a light that didn't come on. Dimming from the app would go through AC Infinity's cloud, with no official way in (T37), so it's left out. Each plug goes straight into the wall, never into a power strip. Tools: none.

### 4. Fans

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4, one per group of fans on a power strip | $20 each | Shelly or Amazon |

Six fans in 2 groups of 3: **$40**. Tools: none.

### 5. Climate control (AC, heater, humidifier, dehumidifier)

Needs: room sensors.

| Item | Price | Where |
|---|---|---|
| Seeed XIAO Smart IR Mate, one per AC (sends the remote's signal) | $12 each | [RobotShop](https://www.robotshop.com/products/seeedstudio-xiao-smart-ir-mate) |
| Shelly Plug US Gen4 for the heater | $20 | Shelly or Amazon |
| Shelly Plug US Gen4 for the humidifier | $20 | Shelly or Amazon |
| Dehumidifier switch: Shelly 1PM Gen4 UL | $30 | [Shelly](https://us.shelly.com/products/shelly-1pm-ul) |
| Packard C230B contactor | $22 | [eBay](https://www.ebay.com/itm/175409524477) |
| Electrical box for it | $30 (est.) | Home Depot |
| **Total, 2 ACs** | **$146** | |

The dehumidifier's $82 switch is mains wiring, so an electrician puts it in. At 575W, a smart plug rated for motors may do instead: check its motor rating first. Tools: none, apart from the electrician's.

### 6. Reservoir level

An ultrasonic sensor above the water, so the app knows how full the tank is in % and in gallons, from the tank's depth. It can't read the top inch or so under the sensor.

| Item | Price | Where |
|---|---|---|
| DFRobot A02YYUW waterproof ultrasonic sensor | $16 | [DFRobot](https://www.dfrobot.com/product-1935.html) |
| ESP32 board | $10 (est.) | Amazon |
| 5V USB power supply | $8 (est.) | Amazon |
| Small waterproof box | $10 (est.) | Amazon |
| **Total, per tank** | **$44** | |

Two reservoirs: **$88**. Tools: soldering iron (maybe, for the board's pins), drill and step bit for the lid.

### 7. Reservoir refill

Needs: reservoir level. Opens a water valve when the tank is low and closes it when full (T191). A float valve in the tank is the backstop: it closes by itself if the hub fails, so the tank can never overflow.

| Item | Price | Where |
|---|---|---|
| 3/4" brass solenoid valve, 12V, closed without power | $33 | [eBay](https://www.ebay.com/itm/120937421000) |
| 12V 2A power supply for the valve | $10 (est.) | Amazon |
| Shelly Plug US Gen4 to switch the power supply | $20 | Shelly or Amazon |
| Kerick mini float valve (backstop) | $12 | [Zoro](https://zoro.com/kerick-float-valve-and-float-with-fixed-arm-m252/i/G1406833) |
| Hose, hose thread adapters and fittings | $20 (est.) | Home Depot |
| **Total, per tank** | **$95** | |

Two reservoirs: **$190**. The valve has pipe thread, not hose thread, so it needs adapters. Fed from whatever water you fill with now (tap or RO). Tools: thread tape, drill and step bit.

### 8. Flood table watering

Needs: leak sensors, and reservoir level to stop on an empty tank.

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4 per fill pump | $20 each | Shelly or Amazon |
| Sonoff SNZB-05P overflow sensor per table | $15 each (est.) | Amazon |
| Shelly Plug US Gen4 per circulation pump | $20 each | Shelly or Amazon |

Two tables and two circulation pumps: **$110**. Tools: none.

### 9. Soil moisture

| Item | Price | Where |
|---|---|---|
| THC-S soil probe (moisture, temp, EC) | $40 each (est.) | Amazon or AliExpress |
| ESP32 board with RS485 adapter | $20 (est.) | Amazon |
| Power supply | $8 (est.) | Amazon |

One board and 4 probes, 2 per table: **$188**. Set each probe up on its own first, since they often come with the same address. Tools: soldering iron, wire stripper, screwdriver.

### 10. Dehumidifier emptying

Needs: reservoir level (for the bucket), leak sensors. Works like Abdul described: when the bucket reads 80%, the pump starts; at 5%, it stops (T191).

| Item | Price | Where |
|---|---|---|
| Reservoir level kit, for the bucket | $44 | See [reservoir level](#6-reservoir-level) |
| Small submersible utility pump, e.g. Superior Pump 91016 | $53 | [Home Depot](https://homedepot.com/p/Superior-Pump-1-6-HP-Submersible-Thermoplastic-Oil-Free-Utility-Pump-91016/314147900) |
| Shelly Plug US Gen4 for the pump | $20 | Shelly or Amazon |
| Hose to a drain | $10 (est.) | Home Depot |
| **Total** | **$127** | |

Simpler, without the hub: a condensate pump with its own float, e.g. Little Giant VCMA-15ULS ($67 at [Walmart](https://www.walmart.com/c/kp/vcma-15ul)), which empties itself and has a safety switch. On a Shelly plug ($20) the app still sees it run. First check whether the dehumidifier has a drain outlet: then it can drain straight into the bucket or a drain. Tools: drill and step bit.

### 11. IPM misting

Needs: reservoir level (for each IPM tank), leak sensors. Two tanks (Athena IPM, and a Bacillus), each with its own pump and line of misters, so products never mix. Sprays on the grower's schedule with the lights off, or by hand from the app. You fill and measure each tank by hand at first (e.g. 90 mL/gal of Athena IPM); dosing the product by pump is another $95 pump later.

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
| Reservoir level kit, so the pump never runs dry | $44 | See [reservoir level](#6-reservoir-level) |
| **Total, per tank** | **$272** | |

Two tanks: **$544**. Abdul's goes in the veg room, not the flower room (Dec 23). Check the misting kit's pressure rating against the pump's. Tools: drill and step bit, thread tape, a tubing cutter or sharp knife.

### 12. Leak sensors

| Item | Price | Where |
|---|---|---|
| Sonoff SNZB-05P water leak sensor | $15 each (est.) | Amazon |

Four spots (under each reservoir, the IPM tanks and the dehumidifier bucket): **$60**. Tools: none.

### 13. pH

Needs: reservoir level, and a circulation pump running.

| Item | Price | Where |
|---|---|---|
| **Reading:** Atlas EZO pH circuit | $46 | [Atlas Scientific](https://atlas-scientific.com/shop/) |
| Atlas isolated carrier board | $33 | [Atlas Scientific](https://atlas-scientific.com/carrier-boards/electrically-isolated-ezo-carrier-board-gen-2/) |
| Lab-grade pH probe | $80 (est.) | Atlas Scientific |
| Water temp probe | $15 (est.) | Atlas Scientific or Amazon |
| ESP32 board and power supply | $18 (est.) | Amazon |
| Calibration liquids | $25 (est.) | Atlas Scientific |
| **Reading total, per reservoir** | **$217** | |
| **Dosing:** Atlas EZO-PMP pump, pH down | $95 | [RobotShop](https://www.robotshop.com/products/atlas-scientific-ezo-pmp-embedded-dosing-pump-blue) |
| Atlas EZO-PMP pump, pH up | $95 | RobotShop |
| Motor power supply and tubing | $15 (est.) | Amazon |
| **Dosing total, per reservoir** | **$205** | |

Two reservoirs: **$844**. Tools: soldering iron, screwdriver.

### 14. EC

Needs: pH reading (shares its board, power and temp probe), reservoir level. To feed the right amount, the app needs the water's volume, which the reservoir level gives in gallons.

| Item | Price | Where |
|---|---|---|
| **Reading:** Atlas K 1.0 conductivity kit (probe, circuit, calibration liquid) | $230 | [RobotShop](https://www.robotshop.com/products/atlas-scientific-conductivity-sensor-k-10-kit) |
| Second isolated carrier board | $33 | Atlas Scientific |
| **Reading total, per reservoir** | **$263** | |
| **Dosing:** 2 Atlas EZO-PMP pumps (Core, and Grow or Bloom) | $190 | RobotShop |

Two reservoirs: **$906**. Athena Pro is a powder, so mix it into liquid concentrates first. Every extra product needs another $95 pump. Tools: as pH.

### 15. CO2 (optional)

| Item | Price | Where |
|---|---|---|
| Apollo AIR-1 with CO2 sensor | $130 | [Local Smart Home Guide](https://localsmarthomeguide.com/products/apollo-air-1/) |

Readings only. Adding CO2 needs its own alarm and shutoff (see the safety rules).

### 16. VPD control

Needs: room sensors and climate control. No new parts: VPD is worked out from the air's temp and humidity, and the climate rules aim for a VPD instead of a fixed humidity. Leaves are often a few degrees cooler than the air, so a leaf temp sensor makes it more accurate. Add it later if wanted.

| Item | Price | Where |
|---|---|---|
| Leaf temp: MLX90614 infrared sensor on an ESP32 (optional) | $30 (est.) | Amazon |

### 17. Runoff

The app asks which watering system a room uses (Abdul, Dec 23), and works out runoff to match (T192):

- **Recirculating (ebb and flow, DWC):** the water comes back to the same reservoir, so the reservoir's pH and EC probes already read the runoff. The app logs how far EC drops each watering, and warns when the drop keeps shrinking over several refills, e.g. 3.0 to 2.5 after one fill, but 3.0 to 2.8 a few fills later. That can mean salt building up in the medium, but plant size, stage, how much they drink and temperature move it too, so it's a warning, not proof. No new parts. Abdul's flood tables are this kind.
- **Drain to waste:** the feed reservoir has pH and EC reading and dosing, as in [pH](#13-ph) and [EC](#14-ec). Runoff drains into its own tank, which only reads pH and EC, never doses, and has a level sensor so it's emptied before it overflows. The grower picks which tables drain into which runoff tank: one per table, one for all, or anything between (Abdul, Dec 23).

| Item, per runoff tank | Price | Where |
|---|---|---|
| pH reading | $217 | See [pH](#13-ph) |
| EC reading | $263 | See [EC](#14-ec) |
| Reservoir level | $44 | See [reservoir level](#6-reservoir-level) |
| **Total** | **$524** | |

Abdul may change to drain to waste later (Dec 23).

### 18. Cameras

Live view and time-lapse from the app, also with the lights off, using the camera's night vision (infrared, generally thought fine for plants, and it can be turned off). The hub can compare pictures over time and alert when a plant is knocked over or something big changes. Spotting discoloration with AI is a bonus, not to be relied on, since the grow lights tint everything. The grower adds any number of cameras, gives each a room and any name, e.g. "Table 1" (Abdul, Dec 23, T193). Abdul wants one per table.

| Item | Price | Where |
|---|---|---|
| Indoor Wi-Fi camera that works without the maker's cloud (RTSP), e.g. TP-Link Tapo or Reolink | $35 each (est.) | Amazon or Best Buy |

Two tables: **$70**. Wi-Fi in the room is good (Abdul, Dec 23). Pictures take space: a time-lapse keeps one picture every few minutes, not video. Tools: none.

### 19. Smoke and heat alert

The heat alert is free: it uses the room sensors, e.g. an alert above 95°F, and the lights already go off when it's too hot. For smoke, keep a normal certified smoke alarm for safety, and add a Zigbee one that sends the alert to the phone through the hub.

| Item | Price | Where |
|---|---|---|
| Zigbee smoke sensor | $25 each (est.) | Amazon |

One room: **$25**. Tools: none.

### 20. Power meter (later)

The plugs already measure everything plugged into them. The AC (switched by its remote) and the dehumidifier (on its own switch) aren't measured. A meter with clamps on their wires in the breaker panel shows when one is told to run but draws nothing, sooner than waiting for the room to stay warm or humid, and what each room's power costs per harvest, e.g. per gram (Abdul, Dec 23: worth it, mostly for commercial growers).

| Item | Price | Where |
|---|---|---|
| Shelly Pro EM with clamps (2 circuits), installed by an electrician | $100 (est.) | Shelly or Amazon |

### 21. Water temp and chilling (later)

Abdul doesn't watch water temp now, but wants the system to nudge him into it (Dec 23). The water temp comes from the pH reading's temp probe, or a $15 probe on its own. A chiller keeps the reservoir cool, switched on a plug like a heater.

| Item | Price | Where |
|---|---|---|
| Shelly Plug US Gen4, for the chiller | $20 | Shelly or Amazon |
| Water temp probe, if there's no pH reading | $15 (est.) | Amazon |

The chiller itself isn't priced. Check its watts against the plug's motor rating first, like the dehumidifier.

### 22. Mother reservoir (mixing station)

From Abdul, Dec 23, for the next room of 4 to 5 tables, each with its own 50-gallon reservoir. One mother tank mixes for all of them, so pH and EC dosing is bought once instead of per reservoir (T194). How it works:

1. A table's reservoir reads low.
2. The mother tank fills with water, then doses each nutrient one at a time, mixing between them, in Athena's order (check the handbook in `docs/` when building: Balance, Core, Grow or Bloom, CalMag is the order to confirm). Then it checks pH and EC and corrects them.
3. One pump sends the mix through a manifold: a pipe with an electric valve on the line to each reservoir. Only the valve to the low reservoir opens, so one pump serves every reservoir. A last valve sends the water back into the mother tank, which is how it mixes.
4. When a reservoir's pH drifts, the mother tank can mix a small batch, e.g. 2 or 3 gallons with pH up or down, and send it there. It holds one mix at a time, so that waits until it's empty, and the reservoir needs room for it. Faster: pH dosing pumps on each reservoir (option below).

**The mother tank, once:**

| Item | Price | Where |
|---|---|---|
| 50-gallon tank with lid | $80 (est.) | Home Depot or a hydro store |
| Water fill: valve, float valve backstop, fittings | $95 | See [reservoir refill](#7-reservoir-refill) |
| Level sensor | $44 | See [reservoir level](#6-reservoir-level) |
| One pump for mixing and sending, e.g. Superior Pump 91016, and its Shelly plug | $73 | [Home Depot](https://homedepot.com/p/Superior-Pump-1-6-HP-Submersible-Thermoplastic-Oil-Free-Utility-Pump-91016/314147900) |
| Manifold: PVC pipe, fittings, a hand shutoff valve per line | $40 (est.) | Home Depot |
| Mixing return valve, 3/4" 12V, closed without power | $33 | [eBay](https://www.ebay.com/itm/120937421000) |
| Valve controller: ESP32 with an 8-relay board (up to 7 reservoirs) | $25 (est.) | Amazon |
| 12V 5A power supply for the valves | $15 (est.) | Amazon |
| pH and EC reading | $480 | See [pH](#13-ph) and [EC](#14-ec) |
| 5 Atlas dosing pumps: Balance, Core, Grow or Bloom, CalMag, pH down | $475 | [RobotShop](https://www.robotshop.com/products/atlas-scientific-ezo-pmp-embedded-dosing-pump-blue) |
| Pump power supply, tubing, jugs for the concentrates | $45 (est.) | Amazon |
| **Total, once** | **$1,405** | |

**Each reservoir it feeds:**

| Item | Price | Where |
|---|---|---|
| Valve on its manifold line, 3/4" 12V, closed without power | $33 | [eBay](https://www.ebay.com/itm/120937421000) |
| Level sensor | $44 | See [reservoir level](#6-reservoir-level) |
| pH and EC reading, to see it drift | $480 | See [pH](#13-ph) and [EC](#14-ec) |
| Tubing from the manifold | $15 (est.) | Home Depot |
| Leak sensor | $15 (est.) | Amazon |
| **Total, per reservoir** | **$587** | |
| Option: pH up and down pumps on the reservoir itself | +$205 | See [pH](#13-ph) |

**Total = $1,405 + $587 × reservoirs.** 4 reservoirs: $3,753. 5 reservoirs: $4,340. With this, the reservoirs need no refill system or EC dosing of their own. Athena Pro is a powder, so mix it into liquid concentrates for the pumps first. Every extra product is another $95 pump. Tools: as pH, plus PVC cement and a pipe cutter ($15 est.).

### 23. Light meter and light leak check

Two kinds, and the light leak check works with either (Abdul, Dec 23): during lights off, any light above a set level gives an alert, e.g. a door's plastic pulled aside or a light that came on by mistake. With the lights on, the meter shows the light at the canopy (PPFD), and DLI is worked out from it (T38).

| Item | Price | Where |
|---|---|---|
| **Cheap:** AS7341 light sensor | $15 (est.) | Amazon or Adafruit |
| ESP32 board and power supply | $18 (est.) | Amazon |
| **Cheap total, per spot** | **$33** | |
| **Accurate:** Apogee SQ-522 quantum sensor | $625 | [Apogee](https://www.apogeeinstruments.com/sq-522-ss-modbus-digital-output-full-spectrum-quantum-sensor/) |

The cheap one is rough until it's checked against an accurate one: borrow or rent an Apogee once to calibrate it. For the light leak check alone, the cheap one is enough. One per room: **$33**. Tools: soldering iron.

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
- **Air (Abdul, Dec 23):** the flower room is nearly sealed: no exhaust or carbon filter. It's one of two bedrooms across a hall from each other, with the doors off and plastic hung in front, not sealed, so some air comes in from the hall. The veg room has an intake fan pulling filtered air from the basement. A nearly sealed room can drop below outdoor CO2 with the lights on, as the plants use it up, so the [CO2](#15-co2-optional) reading is worth more here than in a vented room. The veg room's intake fan takes a $20 plug if it should be switched.
- **Athena Pro:** a powder, so it has to be mixed into two liquid concentrates before pumps can dose it: Core, and Grow or Bloom. That fits the two EC pumps, with the second one switched from Grow to Bloom. Follow Athena's own instructions for the concentrate. Every extra product dosed needs another $95 pump.

**Buy in this order (Abdul's room):**
1. Tools, hub, room sensors and light plugs: **$563**. Test for a few weeks. VPD control comes free with step 2.
2. Fans and climate control: $186
3. Reservoir level and leak sensors: $148
4. Dehumidifier emptying: $127
5. Reservoir refill: $190
6. Flood table watering and soil moisture: $298. Overflow sensors must work before a fill pump is automated
7. Cameras, smoke and heat alert, and light leak check: $128
8. pH, then EC, one reservoir first. Dosing only once its readings have matched a hand meter for a few weeks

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

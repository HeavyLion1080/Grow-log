# Grow Log automation: what each add-on does, and how they work together

From Abdul, Dec 23, 2026. Automation is one system: a hub, plus add-ons a grower picks. Every add-on works on its own, and most do more next to others. Part 1 says what each add-on does by itself. Part 2 says what it can do together with each of the others. Parts and prices are in [AUTOMATION.md](AUTOMATION.md). This describes the plan: none of it is built yet (Phase 6 of the backlog).

## What every add-on can do

So it isn't repeated under each one:

- **See it live in the app:** every reading and every device's state (on, off, how long it's run), from anywhere.
- **History:** every reading and every switch is kept, with graphs, and with why it was switched (schedule, rule, by hand).
- **Switch it from anywhere:** anything that turns on and off can be turned on or off by hand from the app, also away from home. Switched by hand always wins over schedules and rules, until it's handed back.
- **Override a safety stop (Abdul, Dec 24):** a sensor can be wrong. If a safety rule stops something, e.g. a pump because of a leak, the grower can say the sensor is faulty and carry on. They confirm it first, it lasts a limited time, then the safety rule is back on. Just switching the device on by hand does not get past a safety stop.
- **Schedules:** anything that turns on and off can follow a schedule: at set times every day, on set days of the week (e.g. Monday, Thursday and Friday), every few days (e.g. every other day), or on one date. Each run has a start time and how long it runs, or a start and an end time. A schedule can have a first and last day (e.g. veg week 1 to flower week 3), and repeats until then. It's set up for weeks or months ahead.
- **Targets and alerts:** anything that reads can have a target or a range. Outside it for a set time, it sends an alert. An alert is a push notification, or an urgent call and text for the serious ones (T195).
- **Pause:** a grower can pause one device, or all automation in a room, e.g. while working in it.
- **Safe on its own:** every device has a limit that works even if the hub is dead (a longest run time set on the plug itself, a float valve, the machine's own thermostat), and ends up safe after a power cut.
- **Runs without the internet:** schedules and rules run on the hub, so they keep going if the internet or the app is down. Readings are sent later.

# Part 1: what each add-on does on its own

## Hub

The brain. A small computer in the grow that every add-on connects to. It reads the sensors, switches the devices, runs the schedules and rules, and sends everything to Grow Log. One hub runs every room its signal reaches. It has a battery backup, so it keeps going and reports a power cut.

## Climate

### Temp and humidity
Reads the air's temperature and humidity at canopy height, every few minutes. Shows the day's lows and highs without typing them, and VPD worked out from them. Alerts when a room is too hot, too cold, too wet or too dry for a set time. Two per room, so one failed sensor is noticed.

### AC control
Turns an AC on and off, and sets its temperature and mode, by sending its remote's signal, so any AC with a remote works. On a schedule (e.g. cooler with the lights on), or by hand from the app. Never cuts the AC's power. Waits a few minutes between stops and starts, to protect the compressor.

### Heater control
Turns a heater on and off. On a schedule (e.g. only with the lights off) or by hand. The heater's own thermostat stays on as a hard limit, and it stays off after a power cut until the hub decides.

### Humidifier control
Turns a humidifier on and off. On a schedule (e.g. more humid in early veg) or by hand.

### Dehumidifier control
Turns a dehumidifier on and off. On a schedule (e.g. harder right after lights off, when humidity jumps) or by hand. Rests between stops and starts, like the AC.

### VPD control
Works out VPD (how hard the air pulls water from the leaves) from temp and humidity, and from leaf temp with the optional leaf sensor. Shows it live and in history, with the range for each stage, and alerts when it's out of range. On its own it only reads: it steers the room with the climate add-ons (Part 2).

### Fan control
Turns fans on and off, in groups. On a schedule (e.g. always on with the lights, gentler at night) or by hand. Also an intake or exhaust fan.

### CO2 reading
Reads a room's CO2. Shows when the plants use it up with the lights on, which matters most in a sealed room. Alerts when it's low, or dangerously high.

## Light

### Light control
Turns each light on and off, on the light's schedule (e.g. 18/6, then 12/12 at flip) or by hand. Lights with their own schedule and sunrise and sunset keep it, and the add-on is their safety switch. It measures each light's power, so a light that didn't come on, or a dying one, shows up.

### Light meter and light leak
Measures the light at the canopy (PPFD), and works out the day's DLI. During lights off, alerts on any light that gets in, e.g. a door left open. Comes cheap (rough until calibrated) or accurate.

## Water

### Water level
Shows how full a tank is, in % and in gallons, from the tank's size. Shows how fast it's going down, how much was used per watering, and alerts when it's low or nearly full. Works for reservoirs, IPM tanks, a dehumidifier's bucket, a humidifier's tank or a runoff tank. On its own it only watches: no pump needed.

### Reservoir refill
Opens and closes a water valve into a tank. By hand from the app ("fill now"), or on a schedule (e.g. top up every morning for 2 minutes). A float valve in the tank closes it by itself when full, even if the hub is dead.

### Pump control
Turns any small pump on and off: circulation, transfer, air pumps. On a schedule, e.g. every day at 8 am for 10 minutes, Monday, Thursday and Friday at 6 pm, every other day, or always on. By hand from the app, from anywhere. Each pump has a longest run time set on the plug itself, and the app shows when a pump that should be on draws no power.

### Flood table watering
Floods a table: runs its fill pump until the overflow sensor gets wet, then stops, and the water drains back. On a schedule (e.g. every day at lights on, or Monday, Wednesday and Friday) or by hand. Keeps a minimum gap between floods, a longest run time, and no floods late in the day. Each flood is logged with the waterings done by hand.

### Soil moisture
Reads how wet the medium is, per table, and shows the dry-back: how far it dried since the last watering. Alerts when it stays wet too long or gets too dry. Calibrated for peat or coco.

### Dehumidifier emptying
Runs a pump that empties the dehumidifier's bucket into a drain. On a schedule (e.g. twice a day) or by hand. With water level, it empties when the bucket is nearly full instead (Part 2).

### Leak sensors
A small sensor on the floor that alerts at once when it gets wet. Under tanks, pumps, valves and the dehumidifier.

## Feeding

### pH reading
Reads a tank's pH and water temperature all the time. Shows the drift between refills, alerts when it's out of range, and reminds the grower when the probe is due for calibration (and logs it).

### pH dosing
Adds pH up or pH down to a tank by small dosing pumps. On its own, by hand from the app ("add 5 mL of pH down"). Steered by pH reading (Part 2).

### EC reading
Reads a tank's EC (how much food is in the water) all the time. Shows how it drops as the plants feed, alerts when it's out of range, and reminds about calibration.

### EC dosing
Adds nutrients to a tank by small dosing pumps, one product at a time, each with its own pump. By hand from the app ("add 200 mL of Core"). Steered by EC reading and water level (Part 2).

### Runoff tracking
No parts of its own: it watches what comes back from the plants. The grower picks the room's watering system. Recirculating (ebb and flow, DWC) compares the reservoir's EC before and after each watering. Drain to waste compares each runoff tank with its feed. Warns of salt building up in the medium.

### Mother reservoir
A mixing tank that makes the feed for several reservoirs. It fills with water, doses each nutrient in the maker's order with mixing between, checks pH and EC, and sends the mix through a manifold to one reservoir at a time. By hand from the app ("mix 40 gallons for table 2"), or on a schedule (e.g. refill table 1 every Monday).

### Water temp and chilling
Reads a tank's water temperature, and runs a chiller to keep it under a target. On a schedule or by hand too. Alerts when the water is too warm (roots rot faster in warm water).

## Plant health

### IPM misting
Sprays an IPM product over the canopy from its own tank, pump and line of misters, one product per tank. On a schedule set by the grower: set days (e.g. Athena IPM Monday and Thursday), every few days, or patterns like 2 days on, 1 off. Each schedule has a first and last week (e.g. veg week 1 to flower week 3), or none. By hand from the app too ("spray table 2 now"). The tank's mix is kept stirred before spraying.

### Cameras
Live view of a table or room from anywhere, also with the lights off (night vision). A time-lapse from a picture every few minutes. Alerts when something big changes, like a plant knocked over. Each camera has a room and a name the grower picks.

## Safety and cost

### Smoke and heat alert
Alerts on smoke, with an urgent call and text, next to a normal smoke alarm. The heat alert sends one when a room gets far too hot.

### Power meter
Measures the power of the big machines in the breaker panel, like an AC or dehumidifier. Shows what each room's power costs per day and per harvest (e.g. per gram), and alerts when a machine that should run draws nothing.

# Part 2: what each add-on can do with the others

Each link is a rule on the hub: "when this reads X, do Y until it reads Z". The grower sets the numbers. Each one names the exact device it switches. Safety links always win over the others, unless the grower overrides one for a limited time (Part 1), then the grower's switching by hand, schedules, then targets. Each link is listed under both add-ons, so each add-on's section is complete.

## Climate

### Temp and humidity
- **With AC control:** cools when the room gets above its target, stops below it.
- **With heater control:** heats when the room is below its target. Never at the same time as the AC.
- **With humidifier and dehumidifier control:** keeps humidity in its range, never both at once.
- **With VPD control:** the readings VPD is worked out from.
- **With fan control:** fans run harder when the room is warm.
- **With light control:** lights go off when the room is far too hot, then come back one at a time.
- **With IPM misting:** a spray waits until the room is at its spray conditions.
- **With smoke and heat alert:** the heat alert.

### AC control
- **With temp and humidity:** the readings it runs by. Alerts if it runs and the room doesn't cool.
- **With heater control:** never both at once.
- **With dehumidifier control:** an AC that's cooling also dries, so the dehumidifier can wait.
- **With VPD control:** cools to reach the VPD target.
- **With light control:** a cooler target with the lights on, when they make heat.
- **With IPM misting:** brings the room to spray conditions before a spray.
- **With power meter:** shows the AC running by its power draw, so a dead one is noticed sooner.

### Heater control
- **With temp and humidity:** heats below the target.
- **With AC control:** never both at once.
- **With VPD control:** warms to reach the VPD target.
- **With light control:** usually only needed with the lights off.
- **With smoke and heat alert:** off at once on smoke or heat.

### Humidifier control
- **With temp and humidity:** humidifies below the target.
- **With dehumidifier control:** never both at once.
- **With VPD control:** humidifies to reach the VPD target.
- **With water level:** alerts when its tank is nearly empty, and stops it running dry.

### Dehumidifier control
- **With temp and humidity:** dries above the target.
- **With humidifier control:** never both at once.
- **With AC control:** waits while the AC is drying the room.
- **With VPD control:** dries to reach the VPD target.
- **With light control:** runs ahead of lights off, when humidity jumps.
- **With dehumidifier emptying:** turns off if its bucket can't be emptied, before it overflows.
- **With IPM misting:** off during a spray, then on to dry the leaves before lights on.
- **With power meter:** a dead one shows by its power draw.

### VPD control
- **With temp and humidity:** its readings.
- **With AC, heater, humidifier and dehumidifier control:** decides which to run to reach the VPD for the stage: dry, wet, cool or warm.
- **With light control:** other targets with the lights off, changed gradually.

### Fan control
- **With temp and humidity:** harder when warm.
- **With CO2 reading:** runs the intake fan for fresh air when CO2 drops with the lights on.
- **With IPM misting:** off while spraying, so the mist lands on the leaves, then on to dry them.
- **With light control:** a day and a night setting.

### CO2 reading
- **With fan control:** fresh air when CO2 drops.
- **With light control:** only matters with the lights on, so alerts follow the lights.

## Light

### Light control
- **With temp and humidity:** lights off when far too hot.
- **With light meter and light leak:** the leak check only runs with the lights off, and a light that should be on but reads dark gives an alert.
- **With AC, heater, dehumidifier and VPD control:** the light schedule sets the day and night targets.
- **With IPM misting:** sprays only with the lights off, with time to dry before they come on.
- **With cameras:** the daily picture is taken with the lights on, at the same time, for a fair time-lapse.
- **With smoke and heat alert:** lights off on smoke or heat.
- **With power meter:** the lights' share of the power bill.

### Light meter and light leak
- **With light control:** knows when it's lights off, so any light then is a leak.
- **With cameras:** a picture with a light leak alert. Point cameras away from the sensor, since their night vision can set it off.

## Water

### Water level
- **With reservoir refill:** a tank that reads low fills until it reads full.
- **With pump control:** a pump stops when its tank is empty, and one that runs while the level doesn't move stops with an alert. A pump can also start when a tank reaches a level, e.g. a transfer pump.
- **With dehumidifier emptying:** the bucket empties at e.g. 80% and stops at 5%.
- **With flood table watering:** no flood from an empty reservoir, and the water used per flood, after it drains back.
- **With IPM misting:** no spray from an empty tank, and an alert when it's time to refill.
- **With EC dosing:** knows how many gallons are in the tank, so it adds the right amount.
- **With mother reservoir:** a reservoir that reads low asks the mother for a mix.
- **With runoff tracking:** a runoff tank is emptied before it overflows.
- **With humidifier control and water temp and chilling:** neither runs dry.

### Reservoir refill
- **With water level:** fills from low to full, and alerts if the level doesn't rise.
- **With leak sensors:** closes at once on a leak.
- **With EC and pH dosing:** after a refill, the tank is fed, then its pH corrected.
- **With mother reservoir:** fills the mother with water before it mixes.

### Pump control
- **With water level:** stops on an empty tank; starts or stops at levels the grower sets, e.g. empties the dehumidifier's bucket when full.
- **With leak sensors:** stops at once on a leak.
- **With pH and EC dosing:** doses only while the circulation pump mixes.
- **With soil moisture:** a pump can water when the medium dries back to its target.

### Flood table watering
- **With soil moisture:** floods when the medium has dried back to its target, instead of only on a schedule.
- **With water level:** no flood from an empty reservoir, and the water used per flood.
- **With leak sensors:** stops at once on a leak.
- **With pH and EC dosing:** never doses during a flood or while it drains back.
- **With runoff tracking:** each flood is one watering to compare.
- **With IPM misting:** floods first, since the medium must be wet before a spray.

### Soil moisture
- **With flood table watering or pump control:** waters at the dry-back target.
- **With runoff tracking:** the probes' soil EC shows salt building up in the medium itself.

### Dehumidifier emptying
- **With water level:** empties when the bucket is nearly full, stops when it's empty.
- **With dehumidifier control:** turns the dehumidifier off if the bucket can't be emptied.
- **With leak sensors:** stops on a leak.

### Leak sensors
- **With every pump and valve:** all of them nearby stop at once.
- **With urgent alerts:** a call and text, since water on the floor can't wait.

## Feeding

### pH reading
- **With pH dosing:** corrects the pH in small doses, with time to mix and a daily maximum.
- **With EC reading:** shares its board and temp probe.
- **With runoff tracking:** the pH before and after watering.
- **With mother reservoir:** the mother's batch isn't sent until its pH is right, and a reservoir whose pH drifts can get a pH-fixing batch.
- **With water temp and chilling:** its temp probe runs the chiller.

### pH dosing
- **With pH reading:** doses toward the target, and stops if a reading jumps or the probe is overdue.
- **With pump control:** only while the water circulates.
- **With flood table watering:** never during a flood.
- **With reservoir refill and EC dosing:** after a refill and feeding, pH last.

### EC reading
- **With EC dosing:** feeds toward the target.
- **With pH reading:** shares its board.
- **With runoff tracking:** the EC drop per watering.
- **With mother reservoir:** the batch isn't sent until its EC is right.

### EC dosing
- **With EC reading and water level:** adds the right amount for the gallons in the tank, one product at a time.
- **With pH dosing:** feeds first, then pH.
- **With pump control:** only while it mixes.
- **With reservoir refill and flood table watering:** after a refill, never during a flood.

### Runoff tracking
- **With pH and EC reading:** what goes out and what comes back.
- **With water level:** a runoff tank never overflows.
- **With flood table watering:** each flood is one watering to compare.
- **With soil moisture:** soil EC as a second sign of salt buildup.

### Mother reservoir
- **With water level on each reservoir:** a low one gets a fresh mix, through its own valve only.
- **With reservoir refill, pH and EC reading:** fills, mixes and checks the batch before sending it.
- **With pH dosing on a reservoir:** small pH fixes there, without waiting for the mother.
- **With leak sensors:** every valve closes on a leak.

### Water temp and chilling
- **With pH reading:** uses its temp probe.
- **With water level:** never chills an empty tank.
- **With power meter:** the chiller's share of the power bill.

## Plant health

### IPM misting
A spray uses six add-ons, in this order: flood table watering floods first; light control's schedule says it's dark with 3 to 4 hours left; AC and dehumidifier control bring the room to about 72°F and 55 to 65% humidity; fan control stops the fans; the spray runs, if water level says the tank has enough; then the fans and dehumidifier dry the leaves before lights on. A leak, a low tank or the wrong conditions skip that spray, with an alert.

### Cameras
- **With light control:** the time-lapse picture with the lights on, at the same time every day.
- **With light meter and light leak, and smoke and heat alert:** a picture with the alert.
- **With any alert:** a picture from that room, to see what's wrong before going in.

## Safety and cost

### Smoke and heat alert
- **With temp and humidity:** the heat alert.
- **With light control and heater control:** off at once.
- **With cameras:** a picture with the alert.
- **With urgent alerts:** a call and text.

### Power meter
- **With AC and dehumidifier control:** shows they're really running.
- **With light control, water temp and chilling:** each one's share of the bill, and the cost per gram of a harvest.

## Still to decide

- Which links come ready-made and which the grower builds (T191).
- What a rule does when two sensors disagree.
- Two reservoirs low at once on a mother reservoir: which goes first (T194).
- How long a mix needs before reading again, per tank size.
- How long a safety override lasts, and whether smoke and high CO2 can be overridden too.

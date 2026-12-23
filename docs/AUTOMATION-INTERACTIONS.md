# Automation: how the add-ons work together

From Abdul, Dec 23, 2026. Every add-on in [AUTOMATION.md](AUTOMATION.md) stands alone, but most get more useful next to others: one add-on's reading starts or stops another's device. This page lists every way they can work together, so a grower can see what each purchase unlocks. Building it is T191 (one add-on starts another), with the rest in Phase 6 of the backlog.

## How a link works

- **A rule:** "when this reads X, do Y until it reads Z", e.g. when the dehumidifier's bucket reads 80%, run its pump until it reads 5%. The grower sets the numbers in the app.
- **It runs on the hub,** like every rule, so it keeps working without the internet or the app.
- **It names the exact device:** this bucket's pump, never "any pump".
- **Every device has its own safety limit** that doesn't need the rule: a longest run time set on the plug itself, a float valve, an overflow drain, a heater's own thermostat.
- **It checks itself:** if a pump runs and the level doesn't move, or an AC is on and the room doesn't cool, it stops and alerts.
- **Order when rules disagree:** switched by hand first, then safety, then schedules, then targets. A grower can pause all automation in a room.

## 1. Safety, which always wins

| When | Then | Add-ons |
|---|---|---|
| A leak sensor gets wet | Every pump and valve nearby stops, and an urgent alert | Leak sensors + pump control, flood table watering, reservoir refill, mother reservoir, IPM misting, dehumidifier emptying |
| Smoke | Lights and heaters off, urgent call and text | Smoke and heat alert + light control, heater control |
| The room is too hot | Lights off, with an alert, then back on one at a time once it cools | Temp and humidity + light control |
| A tank reads empty | Its pumps stop, so they never run dry | Water level + pump control, flood table watering, IPM misting |
| A tank reads full | Its fill stops; the float valve is the backstop | Water level + reservoir refill, mother reservoir |
| A pump runs but the level doesn't move | The pump stops, with an alert (blocked hose, dead pump) | Water level + any pump |
| The hub or a sensor stops reporting | Grow Log sends the alert, since a dead hub can't | Hub + Grow Log (T143, T195) |
| A pH or EC reading jumps, or a probe is overdue for calibration | Dosing stops, with an alert | pH and EC reading + pH and EC dosing |
| A machine is told to run but draws no power | An alert that it's dead | Power meter, or the plug's own power reading |

## 2. Climate

- **Temp and humidity drive the four machines:** AC, heater, humidifier and dehumidifier each start and stop at the room's targets. Heating and cooling never run together, and nor do humidifying and dehumidifying.
- **Two of a kind:** the second only helps if the first can't keep up, and they take turns going first.
- **Compressors rest:** the AC and dehumidifier have a minimum time on and off, and wait a few minutes after a power cut.
- **VPD control** turns the four into one target: from temp and humidity (and leaf temp, if added) it decides whether to dry, wet, cool or warm the room.
- **Light control sets day and night:** climate and VPD targets change with the lights, gradually, since humidity often jumps right after lights off.
- **The AC also dries:** if it's cooling anyway, the dehumidifier can wait.
- **CO2 in a sealed room:** when CO2 reads low with the lights on, fan control can run the intake fan for fresh air, if the room has one.
- **Fans with heat:** fans can run harder when the room is warm.
- **Checking the work:** an AC that runs while the room doesn't cool, or a dehumidifier while humidity doesn't fall, gives an alert. The power meter shows it sooner, by its power draw.

## 3. Light

- **The light schedule is the clock for other add-ons:** the climate's day and night targets, the light leak check (only during lights off), IPM spraying (only with the lights off) and the cameras' daily picture (lights on, same time every day, for a fair time-lapse).
- **Light leak:** during lights off, the light meter alerts on any light above a set level. Point cameras away from it, since their night vision can set it off.
- **Lights that didn't come on:** the light's plug, or the light meter, shows a light that's off when it should be on.
- **A switch to 12/12** never logs a flip by itself. The app may offer to log one.
- **Light meter with the lights on** gives PPFD at the canopy, and DLI from the light hours (T38).

## 4. Water

- **Refill:** when a reservoir reads low, open its valve until it reads full. The float valve closes it if the hub fails.
- **Dehumidifier emptying:** when its bucket reads e.g. 80%, run its pump until 5%. If the bucket can't empty, dehumidifier control turns the dehumidifier off before it overflows.
- **Flood by dry-back:** soil moisture says the medium has dried back to its target, then flood table watering floods it, first as a suggestion, then by itself. It stops at the overflow sensor or its longest run time, and keeps a gap between floods.
- **Water used:** worked out from the drop in reservoir level after a flood has drained back, so no flow meter is needed.
- **Volume for dosing:** water level gives the gallons in a tank, so EC dosing knows how much to add.
- **Humidifier tank:** water level on it can alert when it's nearly empty.

## 5. Feeding

- **The order after water goes in:** refill, mix (circulation pump on), feed to the EC target, wait, read again, then pH. Never during a flood or while it drains back, and never without the circulation pump running.
- **pH dosing** follows pH reading: small doses, mixing time, a daily maximum, and pH up and down never together.
- **EC dosing** follows EC reading and water level: each product separately, with mixing between, and a daily maximum.
- **Mother reservoir:** a reservoir reads low, then the mother fills with water, doses each nutrient in the maker's order, checks pH and EC, and only then sends the mix, through that reservoir's valve alone. A batch that misses its targets stays in the mother, with an alert. It can also send a small pH-fixing batch to a reservoir whose pH reading drifted.
- **Runoff tracking:** recirculating rooms compare EC before and after each watering, refill by refill, and warn when the drop keeps shrinking (possible salt buildup). Drain-to-waste rooms compare each runoff tank with its feed reservoir.
- **Water temp and chilling:** the water temp from pH reading starts the chiller above a target. It never runs on an empty tank.
- **Calibration reminders:** pH and EC reading remind the grower when a probe is due, and dosing stops if it's overdue.

## 6. IPM misting, step by step

One spray touches six add-ons, in this order:

1. **Water first:** flood table watering floods, so the medium is wet before spraying (Athena's rule).
2. **Lights off:** light control's schedule says it's dark, with 3 to 4 hours left before lights on.
3. **Spray conditions:** AC and dehumidifier control bring the room to about 72°F and 55 to 65% humidity.
4. **Fans off:** fan control stops the fans, so the mist lands on the leaves.
5. **Spray:** the tank's pump runs for the set time, if water level says there's enough, with the stirring pump on first.
6. **Dry off:** fans back on, and the dehumidifier runs to dry the leaves before lights on.

A leak, a low tank or the wrong conditions skip that spray, with an alert. Each product has its own tank and line, so two products never mix.

## 7. Alerts

- **Normal:** a push notification. A room outside its targets for a set time, a tank getting low, a probe due for calibration, the runoff warning, a camera that saw a plant fall over.
- **Urgent:** also a phone call and a text, opted into (T195). Smoke, a leak, a room far too hot, a pH or EC far out of line (e.g. EC 6 or pH 4), the hub or a sensor gone quiet.
- **Cameras** can attach a picture to an alert from their room.

## 8. Which add-on works with which

| Add-on | Works with |
|---|---|
| Temp and humidity | AC, heater, humidifier, dehumidifier, VPD, fans, lights, IPM, smoke and heat |
| AC control | Temp and humidity, heater (never together), dehumidifier, VPD, lights, IPM, power meter |
| Heater control | Temp and humidity, AC, VPD, smoke and heat |
| Humidifier control | Temp and humidity, dehumidifier (never together), VPD, water level |
| Dehumidifier control | Temp and humidity, humidifier, AC, VPD, dehumidifier emptying, IPM, power meter |
| VPD control | Temp and humidity, the four climate machines, lights |
| Fan control | Temp and humidity, CO2, IPM, lights |
| CO2 reading | Fans, lights |
| Light control | Temp and humidity, light meter and leak, climate and VPD, IPM, cameras, smoke and heat, power meter |
| Light meter and light leak | Lights, cameras |
| Water level | Refill, dehumidifier emptying, flood watering, pumps, IPM, EC dosing, mother reservoir, runoff, humidifier, chiller |
| Reservoir refill | Water level, leak sensors, pH and EC dosing, mother reservoir |
| Pump control | Water level, leak sensors, pH and EC dosing |
| Flood table watering | Soil moisture, water level, leak sensors, pH and EC dosing, runoff, IPM |
| Soil moisture | Flood watering, runoff |
| Dehumidifier emptying | Water level, dehumidifier, leak sensors |
| Leak sensors | Every pump and valve, alerts |
| pH reading | pH dosing, EC reading, runoff, mother reservoir, chiller |
| pH dosing | pH reading, pumps, flood watering, refill, water level |
| EC reading | EC dosing, pH reading, runoff, mother reservoir |
| EC dosing | EC reading, water level, pH dosing, pumps, refill, flood watering |
| Runoff tracking | pH and EC reading, water level, flood watering, soil moisture |
| Mother reservoir | Water level, refill, pH and EC reading, pH dosing, leak sensors, runoff |
| Water temp and chilling | pH reading, water level, power meter |
| IPM misting | Water level, lights, flood watering, AC, dehumidifier, fans, leak sensors |
| Cameras | Lights, light leak, smoke and heat, alerts |
| Smoke and heat alert | Temp and humidity, lights, heater, cameras, alerts |
| Power meter | AC, dehumidifier, chiller, lights |

## Still to decide

- Which links come ready-made and which the grower builds (T191).
- What a rule does when two sensors disagree, e.g. two temp sensors 5°F apart.
- Two reservoirs low at once on a mother reservoir: which goes first (T194).
- How long a mix needs before reading again, per tank size.

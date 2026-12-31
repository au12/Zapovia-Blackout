# The cabinet on the landing

`game/src/circuit` solves a real network: three phases of 230 V, 120 degrees apart, every wire and lamp a resistance. World code only joins and separates points (`link`). What lights, glows, burns or trips follows from that. Nothing here is advice for a real cabinet.

## What is wrong
Flat 12's neutral wire (`wire-n12`) has come off, and its stud (`stud-n12`) is burnt: 600 ohms of char between it and the neutral bar. Live arrives, but cannot leave.

## What the test lamp says
Its clip sits on earth. Brightness is (volts / 230) squared.

| Touch | Lamp | Meaning |
|---|---|---|
| `stud-l12` | full | live arrives |
| `stud-n12` | dark | nothing comes back here |
| end of `wire-n12` | bright | live comes through flat 12's bulb: the other half is missing |
| another phase, clip moved to a live stud | brighter than full | 400 V |

## Seven ways to light flat 12
| Way | Flat 12 gets | Catch |
|---|---|---|
| own stud, then tape | 230 V | none: the proper repair |
| earth bar | 229 V | wrong, and it works |
| Valya's stud, after pulling hers | 230 V | flat 11 goes dark |
| heating pipe | about 212 V | dimmer |
| fork or pan beside the burnt stud | 230 V | it can be knocked out |
| lead between the sockets, flat 12's breaker off first | 230 V | with the breaker on: two phases meet, everything trips |
| a bare wire on the burnt stud | about 135 V | only glows, does not count |

A sausage is 1500 ohms: it helps the glow a little. A live stud instead of a neutral gives 400 V and kills the bulb; Tikhon changes it 14 s after the voltage is right again.

## Trips
Each breaker opens on a short, or slowly on an overload. The first time flat 12 gets power, an old stabilizer behind Tikhon's wall draws its inrush and the worn main trips 0.35 s later. It holds the second time. A tripped lever stands in the middle and must go down before it goes up.

The landing's bells, lamp switch, stair button and polisher need the main as well. A dead bell is a measurement.

## Passing the job
Flat 12 above 160 V for 10 seconds without a break. Tikhon has got used to the dark and may switch his breaker off when nobody watches, unless somebody brought him his unpaid bill.

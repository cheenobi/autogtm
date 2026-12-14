# Device safety

Rules for phones attached to the local host. Callers read live telemetry with
`adb`, `pymobiledevice3` or `devicectl` and pass it in before every action.

## Story: Protect attached phones

> As an operator, I want each phone action to keep battery and temperature
> safe, follow a daily warm-up ramp, hold an exclusive lease, pause for any
> login challenge and never reach a STOPped contact.

### A phone runs between 35 and 80 percent battery and 0 and 41 °C

```quint
pure val deviceBatteryMin: int = 35
pure val deviceBatteryMax: int = 80
pure val deviceTempMinC: int = 0
pure val deviceTempMaxC: int = 41

pure def deviceBatterySafe(batteryPct: int, tempC: int): bool =
  batteryPct >= deviceBatteryMin
    and batteryPct <= deviceBatteryMax
    and tempC >= deviceTempMinC
    and tempC <= deviceTempMaxC
```

### The daily warm-up cap never decreases

No actions before day 1, then 5 a day through day 3, 12 through day 7, 25
through day 14, 50 through day 30 and 80 after.

```quint
pure def warmupDailyCap(warmupDay: int): int =
  if (warmupDay < 1) 0
  else if (warmupDay <= 3) 5
  else if (warmupDay <= 7) 12
  else if (warmupDay <= 14) 25
  else if (warmupDay <= 30) 50
  else 80

pure def lawWarmupCapMonotone(dayA: int, dayB: int): bool =
  (dayA <= dayB) implies (warmupDailyCap(dayA) <= warmupDailyCap(dayB))
```

### A phone acts only online, unleased by others, in its safe range and under its warm-up cap

Lockdown or a STOPped target blocks it. A step is also refused while a
CAPTCHA, login or 2FA needs a person.

```quint
pure def canExecuteDeviceAction(
  deviceOnline: bool,
  leasedByOther: bool,
  batteryPct: int,
  tempC: int,
  actionsToday: int,
  warmupDay: int,
  lockdown: bool,
  targetStopped: bool
): bool =
  deviceOnline
    and not(leasedByOther)
    and deviceBatterySafe(batteryPct, tempC)
    and actionsToday >= 0
    and actionsToday < warmupDailyCap(warmupDay)
    and not(lockdown)
    and not(targetStopped)

pure def canDispatchDeviceStep(
  deviceOnline: bool,
  leasedByOther: bool,
  needsTakeover: bool,
  batteryPct: int,
  tempC: int,
  actionsToday: int,
  warmupDay: int,
  lockdown: bool,
  targetStopped: bool
): bool =
  not(needsTakeover)
    and canExecuteDeviceAction(
      deviceOnline, leasedByOther, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped
    )

pure def lawHotOrLowBatteryBlocked(
  deviceOnline: bool,
  leasedByOther: bool,
  batteryPct: int,
  tempC: int,
  actionsToday: int,
  warmupDay: int,
  lockdown: bool,
  targetStopped: bool
): bool =
  (batteryPct < deviceBatteryMin or batteryPct > deviceBatteryMax or tempC < deviceTempMinC or tempC > deviceTempMaxC) implies
    not(canExecuteDeviceAction(deviceOnline, leasedByOther, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped))

pure def lawLeasedOrStoppedDeviceBlocked(
  deviceOnline: bool,
  leasedByOther: bool,
  batteryPct: int,
  tempC: int,
  actionsToday: int,
  warmupDay: int,
  lockdown: bool,
  targetStopped: bool
): bool =
  (not(deviceOnline) or leasedByOther or lockdown or targetStopped) implies
    not(canExecuteDeviceAction(deviceOnline, leasedByOther, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped))

pure def lawTakeoverBlocksDeviceStep(
  deviceOnline: bool,
  leasedByOther: bool,
  batteryPct: int,
  tempC: int,
  actionsToday: int,
  warmupDay: int,
  lockdown: bool,
  targetStopped: bool
): bool =
  not(canDispatchDeviceStep(
    deviceOnline, leasedByOther, true, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped
  ))

pure val batteryPctValues = Set(20, 34, 35, 55, 80, 81, 92)
pure val tempCValues = Set(-1, 0, 32, 41, 42, 45)
pure val actionsTodayValues = Set(-1, 0, 4, 5, 12, 80)
pure val warmupDayValues = Set(0, 1, 3, 4, 7, 8, 14, 15, 30, 31)
pure val dayAValues = Set(0, 1, 3, 4, 7, 8, 14, 15, 30, 31)
pure val dayBValues = Set(0, 1, 3, 4, 7, 8, 14, 15, 30, 31)
```

### A lease lasts at most 300 seconds and never uses a VoIP SIM

It also needs everything a device step needs.

```quint
pure val deviceLeaseMaxSeconds: int = 300

pure def deviceLeaseDurationAndCarrierSafe(leaseSeconds: int, isVoipSim: bool): bool =
  leaseSeconds > 0
    and leaseSeconds <= deviceLeaseMaxSeconds
    and not(isVoipSim)

pure def canAcquireDeviceLeaseSafe(
  deviceOnline: bool,
  leasedByOther: bool,
  needsTakeover: bool,
  batteryPct: int,
  tempC: int,
  actionsToday: int,
  warmupDay: int,
  lockdown: bool,
  targetStopped: bool,
  leaseSeconds: int,
  isVoipSim: bool
): bool =
  canDispatchDeviceStep(
    deviceOnline, leasedByOther, needsTakeover, batteryPct, tempC, actionsToday, warmupDay, lockdown, targetStopped
  ) and deviceLeaseDurationAndCarrierSafe(leaseSeconds, isVoipSim)

pure def lawVoipOrInvalidLeaseBlocked(
  deviceOnline: bool,
  leasedByOther: bool,
  needsTakeover: bool,
  batteryPct: int,
  tempC: int,
  actionsToday: int,
  warmupDay: int,
  lockdown: bool,
  targetStopped: bool,
  leaseSeconds: int,
  isVoipSim: bool
): bool =
  (isVoipSim or leaseSeconds <= 0 or leaseSeconds > deviceLeaseMaxSeconds) implies
    not(canAcquireDeviceLeaseSafe(
      deviceOnline, leasedByOther, needsTakeover, batteryPct, tempC,
      actionsToday, warmupDay, lockdown, targetStopped, leaseSeconds, isVoipSim
    ))

pure val leaseSecondsValues = Set(-1, 0, 60, 300, 301)
```

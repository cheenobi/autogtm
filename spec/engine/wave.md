# Outreach wave

A small outreach wave over two companies. Ana and Ben work at West, where Ana ranks first. Cat works at
East. The model joins the contact limits of
[the local prospecting pipeline](./index.md#story-run-a-local-prospecting-pipeline) and advances one day
at a time. The engine runs the same events on its own records.

## Reach two companies in one wave

### Each person starts without any contact

`due` counts the days until a follow-up may open. `west` and `east` count the days until that company can
be contacted again. The recent counts hold the emails inside the current 48-hour window. `afterStop`
counts emails sent to someone who had already asked to stop.

```rules
Choice Person is one of Ana or Ben or Cat.
Record Contact has firsts of integer, followups of integer, replied of boolean, stopped of boolean, bounced of boolean, due of integer.
Kind Wave means {
  ana of Contact, ben of Contact, cat of Contact, west of integer, east of integer,
  westRecent of integer, eastRecent of integer, afterStop of integer
}.
Value untouched of Contact equals { firsts set to 0, followups set to 0, replied set to false, stopped set to false, bounced set to false, due set to 0 }.
Value initial of Wave equals { ana set to untouched, ben set to untouched, cat set to untouched, west set to 0, east set to 0,
  westRecent set to 0, eastRecent set to 0, afterStop set to 0 }.
Compute personIn(w of Wave, who of Person) returning Contact using if (who is Ana) w.ana else if (who is Ben) w.ben else w.cat.
Compute replaced(who of Person, w of Wave, c of Contact) returning Wave using
  if (who is Ana) { copy of w, ana set to c } else if (who is Ben) { copy of w, ben set to c } else { copy of w, cat set to c }.
```

### Email the highest ranked person once and follow up after everyone

A first email goes to an untouched person at a company with no conversation and no email in the last 48
hours. A follow-up waits until no first email remains. A reply or STOP after an email holds the company.
A bounce ends the sequence for that person only.

```rules
Check conversing(c of Contact) when c.firsts is greater than 0 and (c.replied or c.stopped).
Check companyHeld(w of Wave, who of Person) when
  if (who is Cat) conversing(w.cat) else conversing(w.ana) or conversing(w.ben).
Compute companyWait(w of Wave, who of Person) returning integer using if (who is Cat) w.east else w.west.
Check awaitsFirst(w of Wave, who of Person) when
  personIn(w, who).firsts is 0 and not(personIn(w, who).stopped) and not(companyHeld(w, who)).
Check listExhausted(w of Wave) when not(awaitsFirst(w, Ana)) and not(awaitsFirst(w, Ben)) and not(awaitsFirst(w, Cat)).
Check awaitsFollowup(w of Wave, who of Person) when
  personIn(w, who).firsts is 1 and personIn(w, who).followups is 0 and personIn(w, who).due is 0 and
    not(personIn(w, who).stopped) and not(personIn(w, who).bounced) and not(companyHeld(w, who)) and listExhausted(w).
Check mayEmail(w of Wave, who of Person) when
  (awaitsFirst(w, who) or awaitsFollowup(w, who)) and companyWait(w, who) is 0.
Compute emailed(c of Contact) returning Contact using
  if (c.firsts is 0) { copy of c, firsts set to 1, due set to 14 } else { copy of c, followups set to c.followups plus 1 }.
Check canSend(w of Wave, who of Person) when mayEmail(w, who) and not(who is Ben and mayEmail(w, Ana)).
Compute send(w of Wave, who of Person) returning Wave using
  { copy of replaced(who, w, emailed(personIn(w, who))),
    west set to if (who is Cat) w.west else 2, east set to if (who is Cat) 2 else w.east,
    westRecent set to if (who is Cat) w.westRecent else w.westRecent plus 1,
    eastRecent set to if (who is Cat) w.eastRecent plus 1 else w.eastRecent,
    afterStop set to w.afterStop plus (if (personIn(w, who).stopped) 1 else 0) }.
Check canReply(w of Wave, who of Person) when personIn(w, who).firsts is greater than 0.
Compute reply(w of Wave, who of Person) returning Wave using replaced(who, w, { copy of personIn(w, who), replied set to true }).
Check canBounce(w of Wave, who of Person) when personIn(w, who).firsts is greater than 0.
Compute bounce(w of Wave, who of Person) returning Wave using replaced(who, w, { copy of personIn(w, who), bounced set to true }).
Compute stop(w of Wave, who of Person) returning Wave using replaced(who, w, { copy of personIn(w, who), stopped set to true }).
Compute sooner(days of integer) returning integer using if (days is greater than 0) days minus 1 else 0.
Compute aged(c of Contact) returning Contact using { copy of c, due set to sooner(c.due) }.
Compute day(w of Wave) returning Wave using
  { copy of w, ana set to aged(w.ana), ben set to aged(w.ben), cat set to aged(w.cat),
    west set to sooner(w.west), east set to sooner(w.east),
    westRecent set to if (w.west is greater than 1) w.westRecent else 0,
    eastRecent set to if (w.east is greater than 1) w.eastRecent else 0 }.
Value weight_send equals 6.
Value weight_day equals 12.
```

### A person receives one first email

```rules
Check alwaysOneFirstEmail(w of Wave) when
  w.ana.firsts is at least 0 and w.ana.firsts is at most 1 and w.ben.firsts is at least 0 and w.ben.firsts is at most 1 and
    w.cat.firsts is at least 0 and w.cat.firsts is at most 1.
Check sometimesEveryoneEmailed(w of Wave) when w.ana.firsts is 1 and w.ben.firsts is 1 and w.cat.firsts is 1.
```

### A company receives one email in 48 hours

```rules
Check alwaysOneContactPerWindow(w of Wave) when
  w.west is at least 0 and w.west is at most 2 and w.east is at least 0 and w.east is at most 2 and
    w.westRecent is (if (w.west is greater than 0) 1 else 0) and w.eastRecent is (if (w.east is greater than 0) 1 else 0).
```

### Nothing goes out after STOP

```rules
Check alwaysNothingAfterStop(w of Wave) when w.afterStop is 0.
Check sometimesHeldAfterStop(w of Wave) when w.ana.firsts is 1 and w.ana.stopped and w.ben.firsts is 0.
```

### A person receives at most one follow-up

```rules
Check alwaysOneFollowup(w of Wave) when
  w.ana.followups is at least 0 and w.ana.followups is at most w.ana.firsts and
    w.ben.followups is at least 0 and w.ben.followups is at most w.ben.firsts and
    w.cat.followups is at least 0 and w.cat.followups is at most w.cat.firsts.
Check sometimesFollowedUp(w of Wave) when w.ana.followups is 1.
Value eval_witness_sometimesFollowedUp equals (("send", Ana), ("send", Cat), "day", "day", ("send", Ben), "day", "day", "day",
  "day", "day", "day", "day", "day", "day", "day", "day", "day", ("send", Ana)).
```

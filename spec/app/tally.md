# Tally

A count of greetings. The [app](./index.md)'s greeter refines it, so these
rules hold of its count.

## Story: Count greetings

> As a visitor, I want every greeting counted, one at a time.

### A tally starts at zero and counts one greeting at a time

```quint
type Tally = { greetings: int }

pure val initial: Tally = { greetings: 0 }

pure def greet(t: Tally): Tally = { greetings: t.greetings + 1 }
```

### A tally is never below zero

```quint
pure def alwaysNeverBelowZero(t: Tally): bool = t.greetings >= 0
```

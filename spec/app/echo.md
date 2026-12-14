# Echo

After a greeting, the visitor can ask for a reply. The page requests
`/echo/0.json` without credentials or a referrer, retries a lost answer once,
then offers **Try again**. The network may also repeat and reorder copies
(`std/net`).

## Story: Hear back

> As a visitor, I want my hello answered over an unreliable network without
> my name leaving the page.

### The page keeps the name typed and what it heard, and has sent one hello or none, of which the network holds copies

Only the hello's number goes on the network, never the name.

```quint
import net as N from "./net"

type SecretName = str
type Echo = { name: SecretName, sent: int, net: List[int], heard: str }

pure val initial: Echo = { name: "", sent: 0, net: List(), heard: "" }
pure val iValues = Set(0, 1)
```

### A name can be typed until the hello is sent

```quint
pure def canEnter(e: Echo): bool = e.sent == 0
pure def enter(e: Echo, name: SecretName): Echo = { ...e, name: name }
```

### The page says hello once a name is typed, and again while nothing is in flight and nothing was heard

The page reveals only whether a name was typed.

```quint
pure def declassifyTyped(name: SecretName): bool = name != ""
pure def canAsk(e: Echo): bool = e.sent == 0 and declassifyTyped(e.name)
pure def ask(e: Echo): Echo = { ...e, sent: 1, net: N::send(e.net, 0) }
pure def canResend(e: Echo): bool = e.sent == 1 and e.heard == "" and e.net.length() == 0
pure def resend(e: Echo): Echo = { ...e, net: N::send(e.net, 0) }
```

### The server says something to each hello, but what it says is its own

```quint
const reply: (int) => str
pure def lawTheServerSaysSomething(id: int): bool = reply(id) != ""
```

### The network loses or repeats a copy, or delivers it and the page hears the server's answer

The simulator loses a copy three times as often as anything else, so hellos
are often sent again.

```quint
pure def canLose(e: Echo, i: int): bool = N::has(e.net, i)
pure def lose(e: Echo, i: int): Echo = { ...e, net: N::take(e.net, i) }
pure def canRepeat(e: Echo, i: int): bool = N::has(e.net, i)
pure def repeat(e: Echo, i: int): Echo = { ...e, net: N::repeat(e.net, i) }
pure def canDeliver(e: Echo, i: int): bool = N::has(e.net, i)
pure def deliver(e: Echo, i: int): Echo = { ...e, heard: reply(N::at(e.net, i)), net: N::take(e.net, i) }
pure val weight_lose = 3
```

### Only the hello sent is in flight

```quint
pure def alwaysOnlyTheHelloIsInFlight(e: Echo): bool = N::below(e.net, e.sent)
```

### A hello sent is answered

This holds when the network delivers a copy whenever copies are in flight
again and again, and the page resends whenever nothing stays in flight and
nothing was heard.

```quint
pure def leadsToHeard(e: Echo, later: Echo): bool = e.sent == 1 implies later.heard != ""
pure val fair_deliver = "strong"
pure val fair_resend = "weak"
```

### The page can hear back

```quint
pure def sometimesHeard(e: Echo): bool = e.heard != ""
```

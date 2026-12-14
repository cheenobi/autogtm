# App

The app in `apps/app` greets a person by name and counts the greetings. What
it says is in [Words](./words.md), its count is a [Tally](./tally.md), and
[Echo](./echo.md) asks for a reply without sending the name.

## Story: Say hello

> As a visitor, I want to be greeted by the name I type or open a link with.

### A greeter holds the last name it greeted and how many greetings it gave

It starts with no name and no greetings. A name is typed or comes in the
link; the program knows which from where it read it, never from the event.

```quint
import tally as T from "./tally"
import words.* from "./words"

type Via = Typed | Linked
type Greeter = { name: str, count: int }
type Greeted = { state: Greeter, out: List[Said] }

pure val initial: Greeter = { name: "", count: 0 }
pure val nameValues = Set("", "Ada", "Grace")
```

### Only a name that is not empty can be greeted, and a link greets only a name not greeted last

Greeting remembers the name, counts one more greeting and says hello.
Reopening the same link, as a reload does, greets no one.

```quint
pure def canGreet(g: Greeter, name: str, by: Via): bool = name != "" and (by == Typed or name != g.name)

pure def greet(g: Greeter, name: str, by: Via): Greeted =
  { state: { name: name, count: g.count + 1 }, out: List(hello(name)) }
```

### Once someone has been greeted, the greeter holds a name

```quint
pure def alwaysGreetedHasName(g: Greeter): bool = g.count > 0 implies g.name != ""
```

### The number of greetings is never negative

Found by proof: the count starts at zero and only grows, so a saved negative
count is no history of this greeter.

```quint
pure def alwaysCountIsNonnegative(g: Greeter): bool = g.count >= 0
```

### Every step adds exactly one greeting

```quint
pure def stepCountsOne(before: Greeter, after: Greeter): bool = after.count == before.count + 1
```

### Every step says hello to the name it greeted, once

```quint
pure def stepSaysHello(before: Greeter, after: Greeter, out: List[Said]): bool = out == List(hello(after.name))
```

### A greeting is for the name it was given

This holds whoever was greeted before and however the name came.

```quint
pure def lawGreetsTheNameGiven(g: Greeter, name: str, by: Via): bool = greet(g, name, by).state.name == name
```

### The greeter can give a second greeting

It may be to the same name or a different one.

```quint
pure def sometimesGreetedTwice(g: Greeter): bool = g.count >= 2
```

### As a tally, a greeter is its count

```quint
pure def refinesT(g: Greeter): T::Tally = { greetings: g.count }
```

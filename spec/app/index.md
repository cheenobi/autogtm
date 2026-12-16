# App

The app in `apps/app` shows the workspace overview and each product's pages. It shows the one demo
workspace that `gtm demo` writes and the prototypes render: five products, with Field Notes' dashboard, growth,
research, buyers and drafts pages and Paper Trail's roles page.

## Story: Browse the workspace

> As an operator, I want to open any product's dashboard from the workspace overview and return to it.

### The app shows the overview or one product's dashboard

It opens on the overview, and a reload shows the page it showed last, or the overview if that page is gone.
A product with several pages links them as tabs on each of its pages; `open` names the page, and a product's
first page carries the product's own name.

```quint
type View = { open: str }
type Moved = { state: View, out: List[str] }

pure val initial: View = { open: "" }
pure val productValues = Set("", "field-notes", "summit-compute")
```

### A product opens only when it is named and not already shown

```quint
pure def canOpen(v: View, product: str): bool = product != "" and product != v.open

pure def open(v: View, product: str): Moved = { state: { open: product }, out: List(product) }
```

### The overview returns only from a product

```quint
pure def canHome(v: View): bool = v.open != ""

pure def home(v: View): Moved = { state: { open: "" }, out: List("") }
```

### Every step shows another page

```quint
pure def stepShowsAnotherPage(before: View, after: View): bool = after.open != before.open
```

### Every step announces the page it shows, once

```quint
pure def stepAnnouncesThePage(before: View, after: View, out: List[str]): bool = out == List(after.open)
```

### Opening shows the product given

```quint
pure def lawOpensTheProductGiven(v: View, product: str): bool = open(v, product).state.open == product
```

### The app can show a product

```quint
pure def sometimesProductShown(v: View): bool = v.open != ""
```

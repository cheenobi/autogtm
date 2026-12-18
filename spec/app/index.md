# App

The app in `apps/app`, the prototype in `prototype/index.html` and the files that `gtm demo` writes
share one workspace. Its overview lists five products. Field Notes links to a dashboard, growth,
research, buyers and drafts. Paper Trail links to roles. The other three products appear only
in the overview.

`productValues` supplies sample names for model exploration. The app gets its links from the pages
available in the workspace and remembers the last page. The standalone HTML files use ordinary links.

## Story: Browse the workspace

> As an operator, I want to open any product's pages from the workspace overview and return to it.

### The app shows the overview or one of a product's pages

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

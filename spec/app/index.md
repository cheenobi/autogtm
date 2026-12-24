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

```rules
Record View has open of string.
Record Moved has state of View, out of List[string].

Value initial of View equals { open set to "" }.
Value productValues equals Set("", "field-notes", "summit-compute").
```

### A product opens only when it is named and not already shown

```rules
Check canOpen(v of View, product of string) when product is not "" and product is not v.open.

Compute open(v of View, product of string) returning Moved using { state set to { open set to product }, out set to List(product) }.
```

### The overview returns only from a product

```rules
Check canHome(v of View) when v.open is not "".

Compute home(v of View) returning Moved using { state set to { open set to "" }, out set to List("") }.
```

### Every step shows another page

```rules
Check stepShowsAnotherPage(before of View, after of View) when after.open is not before.open.
```

### Every step announces the page it shows, once

```rules
Check stepAnnouncesThePage(before of View, after of View, out of List[string]) when out is List(after.open).
```

### Opening shows the product given

```rules
Check lawOpensTheProductGiven(v of View, product of string) when open(v, product).state.open is product.
```

### The app can show a product

```rules
Check sometimesProductShown(v of View) when v.open is not "".
```

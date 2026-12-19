// spec/engine/setup.md, "Eligibility and address questions follow the brief's markets and the owner's country"

lemma WorkCountriesFilter(marketCountries: seq<string>, home: string, chosen: seq<string>)
  ensures workCountries(marketCountries, home, chosen) == ProofLib.Filter((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), (marketCountries + ProofLib.Filter((set_x: string) => !((set_x in marketCountries)), chosen)))))
{
}

lemma InWorkCountries(marketCountries: seq<string>, home: string, chosen: seq<string>, x: string)
  ensures x in workCountries(marketCountries, home, chosen) <==> x != "" && (x == home || x in marketCountries || x in chosen)
{
  WorkCountriesFilter(marketCountries, home, chosen);
  ProofLib.FilterMember((set_x: string) => !((set_x in marketCountries)), chosen, x);
  ProofLib.FilterMember((set_x: string) => !((set_x in [home])), (marketCountries + ProofLib.Filter((set_x: string) => !((set_x in marketCountries)), chosen)), x);
  ProofLib.FilterMember((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), (marketCountries + ProofLib.Filter((set_x: string) => !((set_x in marketCountries)), chosen)))), x);
}

lemma CountriesAskedFilter(marketCountries: seq<string>, home: string)
  ensures countriesAsked(marketCountries, home) == (|ProofLib.Filter((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), marketCountries)))| == 0)
{
}

lemma MarketsNamedFilter(marketCountries: seq<string>, home: string, chosen: seq<string>)
  ensures lawEveryCountryTheMarketsNameIsAsked(marketCountries, home, chosen) == !((exists set_x :: set_x in ProofLib.Filter((set_x: string) => !((set_x in [""])), marketCountries) && !((set_x in workCountries(marketCountries, home, chosen)))))
{
}

lemma ChosenFilter(marketCountries: seq<string>, home: string, chosen: seq<string>)
  ensures lawEveryChosenCountryIsAsked(marketCountries, home, chosen) == !((exists set_x :: set_x in ProofLib.Filter((set_x: string) => !((set_x in [""])), chosen) && !((set_x in workCountries(marketCountries, home, chosen)))))
{
}

lemma lawTheHomeCountryIsAlwaysAsked_ensures(marketCountries: seq<string>, home: string, chosen: seq<string>)
  ensures (lawTheHomeCountryIsAlwaysAsked(marketCountries, home, chosen) == true)
{
  InWorkCountries(marketCountries, home, chosen, home);
}

lemma lawEveryCountryTheMarketsNameIsAsked_ensures(marketCountries: seq<string>, home: string, chosen: seq<string>)
  ensures (lawEveryCountryTheMarketsNameIsAsked(marketCountries, home, chosen) == true)
{
  MarketsNamedFilter(marketCountries, home, chosen);
  forall x | x in ProofLib.Filter((set_x: string) => !((set_x in [""])), marketCountries)
    ensures x in workCountries(marketCountries, home, chosen)
  {
    ProofLib.FilterMember((set_x: string) => !((set_x in [""])), marketCountries, x);
    InWorkCountries(marketCountries, home, chosen, x);
  }
}

lemma lawEveryChosenCountryIsAsked_ensures(marketCountries: seq<string>, home: string, chosen: seq<string>)
  ensures (lawEveryChosenCountryIsAsked(marketCountries, home, chosen) == true)
{
  ChosenFilter(marketCountries, home, chosen);
  forall x | x in ProofLib.Filter((set_x: string) => !((set_x in [""])), chosen)
    ensures x in workCountries(marketCountries, home, chosen)
  {
    ProofLib.FilterMember((set_x: string) => !((set_x in [""])), chosen, x);
    InWorkCountries(marketCountries, home, chosen, x);
  }
}

lemma lawAKnownCountryNeedsNoCountryQuestion_ensures(marketCountries: seq<string>, home: string)
  ensures (lawAKnownCountryNeedsNoCountryQuestion(marketCountries, home) == true)
{
  CountriesAskedFilter(marketCountries, home);
  ProofLib.FilterMember((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), marketCountries)), home);
}

lemma lawNoKnownCountryAsksForThem_ensures(home: string)
  ensures (lawNoKnownCountryAsksForThem(home) == true)
{
  CountriesAskedFilter([], home);
  ProofLib.FilterNil((set_x: string) => !((set_x in [home])), []);
  assert ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), [])) == [home];
  if home == "" {
    ProofLib.FilterCons((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), [])));
    ProofLib.FilterNil((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), []))[1..]);
    assert ProofLib.Filter((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), []))) == [];
  } else {
    ProofLib.FilterMember((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), [])), home);
    assert home in ProofLib.Filter((set_x: string) => !((set_x in [""])), ([home] + ProofLib.Filter((set_x: string) => !((set_x in [home])), [])));
  }
}

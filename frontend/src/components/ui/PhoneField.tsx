import { useMemo, useState } from "react";
import { COUNTRIES, likelyCountry, readNumber, wholeNumber } from "../../countries";
import { ExpandIcon, SearchIcon } from "../Icons";
import { Popover, usePopover } from "../Popover";
import { Options } from "./Options";

/** A phone number with its country. In a form, `name` holds the whole number, such as "+919876543210". */
export function PhoneField({ label, name }: { label: string; name: string }) {
  const [country, setCountry] = useState(likelyCountry);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const picker = usePopover();

  const type = (value: string) => {
    const whole = readNumber(value, country); // Pasted or filled in with its code.
    if (whole) setCountry(whole.country);
    setText(whole ? whole.rest : value);
  };
  const found = useMemo(() => {
    const words = query.trim().toLowerCase().replace(/^\+/, "");
    const matches = COUNTRIES.filter((c) => c.name.toLowerCase().includes(words) || c.code.startsWith(words) || c.id.toLowerCase() === words);
    // "in" means India before Argentina.
    const rank = (c: (typeof COUNTRIES)[number]) => (c.code === words || c.id.toLowerCase() === words ? 0 : c.name.toLowerCase().startsWith(words) ? 1 : 2);
    return words ? matches.sort((a, b) => rank(a) - rank(b)) : matches;
  }, [query]);
  const pick = (id: string) => {
    setCountry(COUNTRIES.find((c) => c.id === id)!);
    picker.close();
    setQuery("");
  };

  return (
    <div className="phone-field">
      <label htmlFor={`${name}-number`}>{label}</label>
      <div>
        <button type="button" {...picker.trigger} aria-label={`Country: ${country.name}, +${country.code}`} title={country.name}>
          <span aria-hidden="true">{country.flag}</span>+{country.code}<ExpandIcon />
        </button>
        <input id={`${name}-number`} type="tel" value={text} onChange={(e) => type(e.target.value)} placeholder={country.id === "IN" ? "98765 43210" : "Your number"}
          required autoComplete="tel-national" maxLength={30} pattern="[\d\s\(\)\.\-]{4,}" title="Only the number, without the country code" />
      </div>
      <input type="hidden" name={name} value={wholeNumber(country, text)} />
      {picker.anchor && (
        <Popover anchor={picker.anchor} label="Country" onClose={() => { picker.close(); setQuery(""); }}>
          <div className="picker country-picker">
            <div className="country-search"><SearchIcon />
              <input type="search" value={query} data-focus autoFocus placeholder="Country or code" aria-label="Search countries" maxLength={40} autoComplete="off"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault(); // Not the form around it.
                  if (found[0]) pick(found[0].id);
                }} />
            </div>
            {found.length
              ? <Options label="Country" value={country.id} onPick={pick} options={found.map((c) => ({ value: c.id, label: c.name, hint: `+${c.code}`, icon: <span className="flag-icon" aria-hidden="true">{c.flag}</span> }))} />
              : <p className="picker-note">No country found</p>}
          </div>
        </Popover>
      )}
    </div>
  );
}

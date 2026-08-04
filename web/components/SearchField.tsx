import { SearchIcon } from "./icons";

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="search-field">
      <SearchIcon size={15} />
      <label htmlFor="entry-search" className="sr-only">
        {label}
      </label>
      <input
        id="entry-search"
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

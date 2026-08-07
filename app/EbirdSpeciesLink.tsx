import { ebirdSpeciesUrl } from "./domain/ebird";

export function EbirdSpeciesLink({
  commonName,
  scientificName,
}: {
  commonName: string;
  scientificName: string;
}) {
  const href = ebirdSpeciesUrl(scientificName);
  if (!href) return commonName;

  return (
    <a
      className="ebird-species-link"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${commonName} on eBird (opens in a new tab)`}
    >
      {commonName}
    </a>
  );
}

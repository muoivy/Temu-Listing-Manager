/** Normalize only display/punctuation differences; do not use fuzzy titles,
 * partial matches, product-category similarity, or machine-generated guesses. */
export function normalizedListingTitle(text:string):string {
  return text.normalize('NFKC').toLocaleLowerCase('en-US')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
}

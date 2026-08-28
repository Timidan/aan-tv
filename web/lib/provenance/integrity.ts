/**
 * Integrity language.
 *
 * Signature wording is contract language, not decoration. Two sentences must
 * travel with any statement that a Publication verified, and they are defined
 * once here so no surface can carry the first without the second.
 */

export const INTEGRITY_LANGUAGE = {
  /** What verification is checked against. */
  trustAnchor:
    'Verification uses a public key the checker already held, obtained outside the Publication. A key carried inside a bundle cannot be its own trust anchor.',

  /** What a valid signature proves. */
  proves:
    'A valid signature proves the Publication bytes are intact under that configured public key.',

  /**
   * What it does not prove. This sentence is required wherever `proves` is
   * shown. Vara publishes the source AAN-TV observes; it does not review,
   * approve or endorse AAN-TV.
   */
  doesNotProve:
    'It is not an endorsement by Vara, and it is not a claim that the Method is correct, that any agent is good, or that anything here is ranked or trusted.',

  /**
   * Why evidence the read interface could not verify has no partial rendering.
   *
   * Deliberately not narrowed to a signature. The read interface withholds
   * under one problem type for every evidence or verified-byte condition that
   * stops it serving verified evidence, and this sentence has to be true of all
   * of them.
   */
  withheld:
    'Evidence the read interface could not verify is not shown with a warning attached. Nothing from it is rendered: no identifier, no window, no count, no claim.',

  /** Where verification happens. */
  serverSide:
    'The read interface reports this verdict. This page verifies nothing in the browser and does not claim to.',
} as const;

/** How a reader reproduces the Publication without trusting this page. */
export const OFFLINE_VERIFICATION_COMMANDS = [
  {
    label: 'Verify a Publication against a key you hold',
    command:
      'pnpm --dir core aan publish verify --publication <publication-path> --public-key <key-you-hold.pem>',
  },
  {
    label: 'Recompute it from its public inputs, offline',
    command:
      'pnpm --dir core aan recompute --bundle <publication-path> --clean <empty-directory> --public-key <key-you-hold.pem>',
  },
] as const;

export const RECOMPUTE_MEANING = {
  proves:
    'A match proves the same public inputs and the same Method produce the same canonical bytes and the same Publication identifier.',
  doesNotProve:
    'It proves nothing about whether the Method is right, whether the source was complete, or whether anything observed is good.',
} as const;

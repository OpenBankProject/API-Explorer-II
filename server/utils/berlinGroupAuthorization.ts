/**
 * Which bearer token a Berlin Group call sends.
 *
 * A Berlin Group call identifies the TPP, and the consent identifies the PSU. API Explorer II
 * therefore sends its own client-credentials token, from the identity provider the user signed in
 * with, so OBP-API takes the TPP from the token. Sent with the person's token, OBP-API can only
 * identify the TPP by the certificate, and one certificate names one Consumer: the consents
 * created through the other provider's client could then not be read.
 *
 * When the provider's client cannot use client credentials (no secret, or the provider refuses
 * the grant) the person's token is sent, as before.
 */

export interface ClientCredentialsSource {
  canUseClientCredentials(): boolean
  getClientCredentialsToken(): Promise<string>
}

export async function berlinGroupBearerToken(
  personToken: string | undefined,
  providerClient: ClientCredentialsSource | undefined,
  log: { warn: (...args: unknown[]) => void } = console
): Promise<string | undefined> {
  if (!personToken || !providerClient || !providerClient.canUseClientCredentials()) {
    return personToken
  }
  try {
    return await providerClient.getClientCredentialsToken()
  } catch (error) {
    log.warn(
      "Berlin Group: no client-credentials token, sending the person's token instead:",
      error instanceof Error ? error.message : error
    )
    return personToken
  }
}

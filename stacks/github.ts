import * as Cloudflare from '@alchemy.run/cloudflare'
import * as GitHub from '@alchemy.run/github'
import * as Alchemy from 'alchemy'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Redacted from 'effect/Redacted'

/**
 * One-shot: mint the CI token and write it to Actions secrets.
 *
 *   GITHUB_TOKEN=$(gh auth token) bunx alchemy deploy \
 *     --config stacks/github.ts --stage production --profile martin
 *
 * Re-run to update policies in place. Don't destroy it (deletes the token
 * and both secrets).
 */
const OWNER = 'martinmiglio'
const REPOSITORY = 'site'

export default Alchemy.Stack(
  'github',
  {
    providers: Layer.mergeAll(Cloudflare.providers(), GitHub.providers()),
    state: Cloudflare.state()
  },
  Effect.gen(function* () {
    const { accountId } = yield* yield* Cloudflare.CloudflareEnvironment
    const accountResource = `com.cloudflare.api.account.${accountId}`

    // Both production and PR previews use this token today. The zone policy
    // (Workers Routes/DNS/Zone/Dynamic URL Redirects) is only needed for
    // production custom domains and redirects; previews stay on workers.dev.
    // Secrets Store Write is only needed to bootstrap the account's Alchemy
    // state store/secrets; normal CI reads the existing store secret via an
    // edge preview (Workers Scripts Write + Secrets Store Read). Workers Tail
    // Read is for debugging, not deploys.
    //
    // A separate preview token could drop the zone policy, Workers Tail Read
    // and (once the state store exists) Secrets Store Write, then be wired as
    // CLOUDFLARE_PREVIEW_API_TOKEN in deploy-preview.yml/destroy-preview.yml.
    // That is not enabled here because it has not been verified against a real
    // preview deploy/destroy and state-store bootstrap would fail without
    // Secrets Store Write. The build command in alchemy.run.ts scrubs all
    // Cloudflare credential env vars from the build subprocess so PR build
    // hooks never receive the deploy token.
    const token = yield* Cloudflare.ApiToken.AccountApiToken('CiToken', {
      name: 'martin-site-ci',
      accountId,
      policies: [
        {
          effect: 'allow',
          permissionGroups: [
            'Workers Scripts Write',
            'Account Settings Read',
            'Secrets Store Read',
            'Secrets Store Write',
            'Workers Tail Read'
          ],
          resources: { [accountResource]: '*' }
        },
        {
          effect: 'allow',
          permissionGroups: [
            'Workers Routes Write',
            'DNS Write',
            'Zone Read',
            'Dynamic URL Redirects Read',
            'Dynamic URL Redirects Write'
          ],
          resources: {
            [accountResource]: { 'com.cloudflare.api.account.zone.*': '*' }
          }
        }
      ]
    })

    yield* GitHub.Secrets({
      owner: OWNER,
      repository: REPOSITORY,
      secrets: {
        CLOUDFLARE_API_TOKEN: token.value,
        CLOUDFLARE_ACCOUNT_ID: Redacted.make(accountId)
      }
    })

    return { tokenId: token.tokenId }
  })
)

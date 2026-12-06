import * as Cloudflare from '@alchemy.run/cloudflare'
import * as GitHub from '@alchemy.run/github'
import * as Alchemy from 'alchemy'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import * as Redacted from 'effect/Redacted'

/**
 * One-shot stack: mint the scoped Cloudflare token CI deploys with, and write
 * it into the repository's Actions secrets.
 *
 * Deploy from a machine with `gh` authenticated:
 *
 *   GITHUB_TOKEN=$(gh auth token) bunx alchemy deploy \
 *     --config stacks/github.ts --stage production --profile martin
 *
 * Re-run it to update the token's policies (an in-place update preserves the
 * value). Do NOT destroy this stack — that deletes the token and both Actions
 * secrets, breaking CI. Do not deploy it with the CI token itself; it needs
 * Account API Token Provisioning.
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
          // Custom domains for production and preview stages, plus the
          // `www` → apex redirect (a Rulesets phase entrypoint).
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

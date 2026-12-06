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

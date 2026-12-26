# Setting up the stores

Once, by hand. After this, [publish-devtools.yml](../../../.github/workflows/publish-devtools.yml) sends every version. The texts and images for the dashboards are in [listing.md](listing.md).

Start with Chrome: its review can take weeks.

## 1. The packages

```bash
pnpm install
pnpm -C packages/devtools run zip
pnpm -C packages/devtools run zip:sources
```

They are in `packages/devtools/dist`. The source archive has what is committed, so commit first.

## 2. The first version in each store

| Store | Dashboard | Package |
|---|---|---|
| Chrome | [Developer Dashboard](https://chrome.google.com/webstore/devconsole): pay the one-time fee, turn on 2-step verification, *New item* | `eligius-devtools-<version>-chrome.zip` |
| Firefox | [Developer Hub](https://addons.mozilla.org/developers/): *Submit a New Add-on*, *On this site* | `eligius-devtools-<version>-firefox.zip`, and `eligius-devtools-sources.zip` when it asks for the source code |

The privacy page has to be on the website first: merge this to `main` before you submit.

## 3. The GitHub environment

In the repository: *Settings*, *Environments*, *New environment*, name `browser-stores`. Under *Deployment branches and tags* choose *Selected branches and tags* and add `main`. The variables and secrets below go in this environment, not in the repository.

| Name | Kind | From |
|---|---|---|
| `CHROME_EXTENSION_ID` | variable | the item in the Chrome dashboard |
| `CHROME_PUBLISHER_ID` | variable | the Chrome dashboard, *Publisher*, *Settings* |
| `GOOGLE_IDENTITY_PROVIDER` | variable | step 4 |
| `GOOGLE_SERVICE_ACCOUNT` | variable | step 4 |
| `FIREFOX_JWT_ISSUER` | secret | [API key](https://addons.mozilla.org/developers/addon/api/key/), *JWT issuer* |
| `FIREFOX_JWT_SECRET` | secret | the same page, *JWT secret* |

## 4. Chrome without a stored key

Make a project in the [Google Cloud Console](https://console.cloud.google.com), open *Cloud Shell* there, put in the id of the project, and run:

```bash
PROJECT_ID=your-project-id

gcloud config set project "$PROJECT_ID"
gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com sts.googleapis.com

gcloud iam service-accounts create chrome-web-store
gcloud iam workload-identity-pools create github --location=global

# Only this repository (by its number, which a new owner of the name does not have), and only
# jobs of the environment browser-stores
gcloud iam workload-identity-pools providers create-oidc eligian \
  --location=global --workload-identity-pool=github \
  --issuer-uri=https://token.actions.githubusercontent.com \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
  --attribute-condition="assertion.repository_id == '1076281358' && assertion.environment == 'browser-stores'"

POOL=$(gcloud iam workload-identity-pools describe github --location=global --format="value(name)")
gcloud iam service-accounts add-iam-policy-binding "chrome-web-store@$PROJECT_ID.iam.gserviceaccount.com" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$POOL/attribute.repository_id/1076281358"

echo "GOOGLE_IDENTITY_PROVIDER=$POOL/providers/eligian"
echo "GOOGLE_SERVICE_ACCOUNT=chrome-web-store@$PROJECT_ID.iam.gserviceaccount.com"
```

Then add the address of the service account in the Chrome dashboard, under *Account*. A publisher can have one.

Google documents each part of this, but not the whole for the Chrome Web Store. If the dry run fails at *Submit* while *Log in to Google* passed, use a key instead: make one for the service account, store it as the secrets `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` and `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY`, give those to the step *Submit*, and take out *Log in to Google* and `CHROME_SERVICE_ACCOUNT_ACCESS_TOKEN`.

## 5. Try it

*Actions*, *Publish DevTools*, *Run workflow*, with *Dry run* on. It builds and checks the packages, logs in to every store and sends nothing.

## Every version after that

1. Raise the version in `packages/devtools/package.json`, with a section in `CHANGELOG.md`, and merge it to `main`.
2. Run the workflow. Chrome refuses a version while another one is in review: wait for it, or cancel it in the dashboard.
3. Failed for one store? Run it again with only that store on.

A change of the texts or screenshots in Chrome is by hand. The texts for Firefox go with the next version, from `amo.json`.

## Edge: not for now

Since 2026-12-26: the registration for the Microsoft Edge program in Partner Center stops with "we don't recognize the program name". Until it works, the workflow does not send to Edge Add-ons. Users of Edge can install the extension from the Chrome Web Store.

When it works:

1. In [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge): register (free), *Create new extension*, with the package for Chrome.
2. Put the job `edge` and its checkbox back in the workflow (`git log -- .github/workflows/publish-devtools.yml` has the commit that took them out). It runs `scripts/publish-edge.ts`, which is still there, with its tests.
3. In the environment `browser-stores`: the variables `EDGE_PRODUCT_ID` (the extension in Partner Center) and `EDGE_CLIENT_ID` (*Publish API*), and the secret `EDGE_API_KEY` (*Publish API*; **it expires**: the page shows the date). A dry run checks the key, not the product id.

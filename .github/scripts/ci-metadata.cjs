const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { comparePublishedVersions } = require('./release-policy.cjs');

function changesSince(tag, sha) {
  return execFileSync('git', ['log', '--no-merges', '--format=%B%x00', tag + '..' + sha], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  }).split('\0').map(message => message.trim()).filter(Boolean);
}

function nextVersion(stable, changes) {
  const [major, minor, patch] = stable.split('.').map(BigInt);
  let feature = false;
  for (const message of changes) {
    if (/^[a-z]+(?:\([^)]+\))?!:|^BREAKING[ -]CHANGE:/m.test(message)) return `${major + 1n}.0.0`;
    if (/^feat(?:\([^)]+\))?:/i.test(message)) feature = true;
  }
  return feature ? `${major}.${minor + 1n}.0` : `${major}.${minor}.${patch + 1n}`;
}

function buildMetadata(env, defaultVersion, published = [], readChanges = changesSince, headTags = []) {
  const ref = env.GITHUB_REF || '';
  const event = env.GITHUB_EVENT_NAME;
  const tagged = /^refs\/tags\/[vr]/.test(ref);
  let version = env.INPUT_VERSION || (tagged ? ref.slice('refs/tags/v'.length) : defaultVersion.trim());
  if (!/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(version)) {
    throw new Error(`Invalid CraftBox version: ${JSON.stringify(version)}`);
  }
  if (!/^[0-9a-f]{40,64}$/.test(env.GITHUB_SHA || '') || !/^[1-9][0-9]*$/.test(env.GITHUB_RUN_NUMBER || '')) {
    throw new Error('Missing or invalid GitHub build identity');
  }
  const primary = ref === 'refs/heads/master';
  const preview = ref === 'refs/heads/preview';
  const publish = (event === 'push' && (primary || preview || tagged)) ||
    (event === 'workflow_dispatch' && (primary || preview) && env.INPUT_PUBLISH === 'true');
  const tags = published.filter(release => !release.draft && /^[vr]\d+\.\d+\.\d+(?:-preview\.\d+)?$/.test(release.tag) &&
    release.prerelease === release.tag.includes('-preview.')).map(release => release.tag)
    .sort((a, b) => comparePublishedVersions(b, a));
  const stable = tags.find(tag => !tag.includes('-preview.'));
  const previous = tags.find(tag => tag.includes('-preview.'));
  const existing = tags.find(tag => headTags.includes(tag) && tag.includes('-preview.') === preview);
  if (publish && !tagged && !env.INPUT_VERSION && existing) {
    version = existing.slice(1).split('-')[0];
  } else if (publish && !tagged && !env.INPUT_VERSION && stable) {
    const next = nextVersion(stable.slice(1), readChanges(stable, env.GITHUB_SHA));
    if (comparePublishedVersions(next, version) > 0) version = next;
    if (preview && previous && comparePublishedVersions(previous, version) > 0) {
      version = previous.slice(1).split('-')[0];
    }
  }
  const last = tags.find(tag => tag.slice(1).startsWith(version + '-preview.'));
  let sequence = last ? BigInt(last.split('-preview.')[1]) + 1n : 1n;
  if (preview && existing && existing.slice(1).startsWith(version + '-preview.')) {
    sequence = BigInt(existing.split('-preview.')[1]);
  }
  const buildTag = publish ? `${version}${preview ? `-preview.${sequence}` : ''}` : `${version}-dev.${env.GITHUB_RUN_NUMBER}.${env.GITHUB_SHA.slice(0, 7)}`;
  return {
    version,
    build_tag: buildTag,
    release_tag: `v${buildTag}`,
    publish: String(publish),
    channel: preview ? 'preview' : primary || tagged ? 'stable' : 'development',
    prerelease: String(preview),
    make_latest: String(!preview),
    unlock_packs: String(event !== 'pull_request' && Boolean(env.REPO_KEY)),
  };
}

module.exports = { buildMetadata };

if (require.main === module) {
  const releases = JSON.parse(process.env.CRAFTBOX_PUBLISHED_RELEASES || '[]');
  const headTags = execFileSync('git', ['tag', '--points-at', 'HEAD'], { encoding: 'utf8' }).trim().split(/\r?\n/);
  const values = buildMetadata(process.env, fs.readFileSync('VERSION', 'utf8'), releases, changesSince, headTags);
  const output = Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n';
  fs.appendFileSync(process.env.GITHUB_OUTPUT, output);
  console.log(`CraftBox ${values.build_tag}; publish=${values.publish}`);
}

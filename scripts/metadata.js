const { execSync } = require('child_process');
const { writeFileSync } = require('fs');

const evaluate = (cmd) => execSync(cmd, { shell: 'bash' }).toString().trim();

const built = evaluate('date -u -Iseconds');

const buildInfo = require('./git_build_info').getGitBuildInfo();
const packageInfo = require('../package.json');

const getBranchPreFix = () => {
  const edition = packageInfo.edition;

  if (edition === 'stable') {
    return 'rel';
  } else if (buildInfo?.branch === 'fs2020-main') {
    return 'dev';
  } else if (buildInfo?.branch === 'fs2020-experimental') {
    return 'exp';
  } else {
    return `${buildInfo?.branch ?? 'unknown'}`;
  }
};

const version = 'v' + packageInfo.version + `-${getBranchPreFix()}` + `.${buildInfo?.shortHash ?? 'unknown'}`;

// Only set by the workflows that upload to the CDN, so local and pull request builds are never checked for updates.
const cdnPath = process.env.CDN_BUCKET_DESTINATION || '';

const object = {
  built,
  ref: buildInfo?.ref ?? '',
  sha: buildInfo?.commitHash ?? '',
  actor: buildInfo?.actor ?? '',
  event_name: buildInfo?.event ?? 'manual',
  pretty_release_name: buildInfo?.releaseName ?? '',
  version: version ?? '',
  cdn_path: cdnPath,
  // Has to match the version in the modules.json, which the fragment scripts take from the same file.
  cdn_version: cdnPath ? require('./fragmenter_version').version : '',
};

const outDirArg = process.argv[2];

if (!outDirArg) {
  console.error('Cannot create build_info.json without output directory.');
  process.exit(1);
}

process.chdir(outDirArg);

const filePrefixArg = process.argv[3];

if (!filePrefixArg) {
  console.error('Cannot create build_info.json without build info file prefix.');
  process.exit(1);
}

object.version = filePrefixArg + '-' + object.version;

const write = (file) => writeFileSync(file, JSON.stringify(object, null, 4));

write(`${filePrefixArg}_build_info.json`);

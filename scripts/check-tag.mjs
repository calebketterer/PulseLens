import fs from 'node:fs';
const version=JSON.parse(fs.readFileSync('package.json','utf8')).version;
if(process.env.GITHUB_REF_NAME!==`v${version}`)throw Error(`Tag must be v${version}`);

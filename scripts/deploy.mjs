import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const run=(...args)=>execFileSync('git',args,{stdio:'inherit'});
try {
 const version=JSON.parse(readFileSync('package.json','utf8')).version;
 if(!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Expected a stable numeric version.');
 const tag=`v${version}`;
 if(git('branch','--show-current')!=='main') throw Error('Deploy from main.');
 if(git('status','--porcelain')) throw Error('Commit your changes before deploying.');
 execFileSync(process.execPath,[process.env.npm_execpath,'run','release:check'],{stdio:'inherit'});
 if(git('status','--porcelain')) throw Error('Validation changed tracked files; review and commit them.');
 run('fetch','origin','main','--tags');
 const head=git('rev-parse','HEAD');
 if(git('tag','--list',tag) && git('rev-list','-n','1',tag)!==head) throw Error(`${tag} already points to another commit. Use a new version.`);
 if(git('ls-remote','--tags','origin',`refs/tags/${tag}`)) throw Error(`${tag} already exists remotely. Check GitHub Actions or rerun the existing workflow.`);
 if(!git('tag','--list',tag)) run('tag',tag);
 run('push','--atomic','origin','HEAD:refs/heads/main',`refs/tags/${tag}`);
 console.log(`Deployment triggered for ${tag}. Review the draft after builds finish: https://github.com/calebketterer/PulseLens/actions`);
} catch(e){console.error(e.message);process.exitCode=1;}

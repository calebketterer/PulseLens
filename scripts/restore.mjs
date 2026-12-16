import {execFileSync} from 'node:child_process';
const files=execFileSync('git',['ls-files','--deleted','-z']);
if(files.length){execFileSync('git',['restore','--source=HEAD','--pathspec-from-file=-','--pathspec-file-nul'],{input:files,stdio:['pipe','inherit','inherit']});console.log('Restored missing tracked files.');}else console.log('No missing tracked files.');

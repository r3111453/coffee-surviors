// Playwright 1.58 checks the predicate before resolving its Promise.
// A pending IndexedDB read can therefore pass waitForFunction even if it
// resolves to false. Poll resolved values and propagate actual read errors.
module.exports=async function waitForLocalRead(page,read,arg,{timeout,polling=300}){
  const deadline=Date.now()+timeout;
  do{
    const result=await page.evaluate(read,arg);
    if(result)return result;
    await page.waitForTimeout(polling);
  }while(Date.now()<deadline);
  throw Error('Local profile did not reach expected state within '+timeout+' ms');
};

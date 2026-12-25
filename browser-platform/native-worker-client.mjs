// A worker-per-call matches the isolation of the original Node subprocess.
export function runNativeWorker(payload,{timeoutMs=20000,workerUrl=new URL('./native-worker.mjs',import.meta.url)}={}) {
  if (!Number.isFinite(timeoutMs)||timeoutMs<=0) return Promise.reject(new TypeError('Invalid worker timeout'));
  return new Promise((resolve,reject)=>{
    let worker;
    try { worker=new Worker(workerUrl,{type:'module'}); } catch(error) { reject(error); return; }
    let timer;
    function finish(fn,value){clearTimeout(timer);worker.terminate();fn(value);}
    worker.onmessage=({data})=>data?.ok===true
      ?finish(resolve,data.result)
      :finish(reject,new Error(data?.error??'Invalid worker response'));
    worker.onerror=e=>{e.preventDefault();finish(reject,new Error(e.message||'Worker execution failed'));};
    worker.onmessageerror=()=>finish(reject,new Error('Worker response cannot be decoded'));
    timer=setTimeout(()=>finish(reject,new Error('Native worker timed out')),timeoutMs);
    try {worker.postMessage(payload);} catch(error){finish(reject,error);}
  });
}

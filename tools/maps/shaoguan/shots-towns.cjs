const {openBoard,installSurface,measureModels,shoot}=require('../model-check.cjs');
const fs=require('fs'),path=require('path');
(async()=>{
 const out=path.join(__dirname,'out');
 const {page,browser,errors}=await openBoard('shaoguan',{gpu:true});
 try {
  await page.evaluate(installSurface);
  const result=await page.evaluate(measureModels,{kind:'buildings'});
  const count=await page.evaluate(()=>groundBuildings.length);
  console.log(count,result.count,result.floating,result.maxGapM);
  fs.writeFileSync(path.join(out,'models.json'),JSON.stringify(result));
  for(const [id,x,y] of [['B',37.53,45.84],['F',37.72,31.94],['A',30.68,16.95],['C',60.45,63.86],['steel',41.9,34.42]]){
   const dir=path.join(out,id);
   fs.mkdirSync(dir,{recursive:true});
   await shoot(page,dir,x,y);
   console.log(id);
  }
  if(errors.length) throw Error(errors.join('\n'));
  if(result.floating) process.exitCode=1;
 }finally{await browser.close();}
})();

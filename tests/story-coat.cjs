// Incomplete non-starter gear is rerolled on login. Quality two gives
// the Fur Coat one card slot and two affixes. Keep the original shirt.
module.exports=owner=>({
  uid:'castle-coat',itemId:2311,owner,cards:[null],refine:3,
  tier:1,quality:2,ilvl:15,affixes:[{stat:'vit',value:1},{stat:'int',value:1}]
});

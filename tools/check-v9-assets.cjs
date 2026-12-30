const fs=require("fs");
const path=require("path");
const dir=path.join(__dirname,"..","assets","v9");
const expected={v9_green_valley_bg:[440,2024],v9_fishing_cove_bg:[440,1600],v9_roadside_cafe_bg:[440,1100],v9_city_square_bg:[440,1200],v9_manager_idle:[256,256],v9_manager_work:[256,256],v9_manager_walk:[256,256]};
for(const [name,[w,h]] of Object.entries(expected)){const f=path.join(dir,name+".webp");if(!fs.existsSync(f)) throw Error("Missing "+f);}
console.log("V9 asset manifest present",Object.keys(expected).length,"core assets");

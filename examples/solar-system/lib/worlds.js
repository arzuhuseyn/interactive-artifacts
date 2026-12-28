// Approximate Earth ratios, NASA NSSDC Planetary Fact Sheet.
export const worlds=[
  ['Mercury',.241,.378,'#ab9e92','The innermost rocky world completes more than four orbits in one Earth year.'],
  ['Venus',.615,.907,'#f3bf7b','Bright clouds hide a rocky surface. Venus spins in the opposite direction from Earth.'],
  ['Earth',1,1,'#529efa','The oceans, continents and clouds of our home planet make a striking mosaic from orbit.'],
  ['Mars',1.88,.377,'#ea7957','Iron oxides tint the dusty surface of this small rocky planet a rusty red.'],
  ['Jupiter',11.9,2.36,'#e1ac88','Bands of clouds wrap around the largest planet. The Great Red Spot is an enormous storm.'],
  ['Saturn',29.4,.916,'#efce94','Countless pieces of ice and rock trace a broad system of rings around this gas giant.'],
  ['Uranus',83.7,.889,'#91e8e7','This ice giant spins nearly on its side. A season can last more than twenty Earth years.'],
  ['Neptune',163.7,1.12,'#7192ff','The outermost planet takes more than a century to complete one trip around the Sun.']
].map(([name,year,g,color,fact],index)=>({name,year,g,color,fact,index,path:name.toLowerCase()+'.html'}));

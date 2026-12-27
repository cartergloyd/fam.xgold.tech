// Vanilla Minecraft Java 1.21.11 adult entity geometry for the pet renderer.
// Vanilla pixels; y up, ground y=0, faces +z, +x is the animal's left.
// 'from' is the unrotated min corner in model space; rotation is degrees about pivot, X then Y then Z.
window.petModels = {
  rabbit: {
    size: [64,32],
    texture: "rabbit/brown",
    variants: {"brown":"rabbit/brown","white":"rabbit/white","black":"rabbit/black","white_splotched":"rabbit/white_splotched","gold":"rabbit/gold","salt_and_pepper":"rabbit/salt"},
    parts: [
      { name: "head", pivot: [0,8,1], rotation: [0,0,0], cubes: [
        { from: [-2.5,8,1], size: [5,4,5], uv: [32,0], inflate: 0, mirror: false },
        { from: [-0.5,9.5,5.5], size: [1,1,1], uv: [32,9], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,5,-8], rotation: [-20,0,0], cubes: [
        { from: [-3,2,-8], size: [6,5,10], uv: [0,0], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [3,7,1], rotation: [-10,0,0], cubes: [
        { from: [2,0,0], size: [2,7,2], uv: [8,15], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [3,6.5,-3.7], rotation: [-21,0,0], cubes: [
        { from: [2,2.5,-8.7], size: [2,4,5], uv: [30,15], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [3,6.5,-3.7], rotation: [0,0,0], cubes: [
        { from: [2,0,-7], size: [2,1,7], uv: [26,24], inflate: 0, mirror: false } ] },
      { name: "ear_l", pivot: [0,8,1], rotation: [0,-15,0], cubes: [
        { from: [0.5,12,1], size: [2,5,1], uv: [58,0], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-3,7,1], rotation: [-10,0,0], cubes: [
        { from: [-4,0,0], size: [2,7,2], uv: [0,15], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-3,6.5,-3.7], rotation: [-21,0,0], cubes: [
        { from: [-4,2.5,-8.7], size: [2,4,5], uv: [16,15], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-3,6.5,-3.7], rotation: [0,0,0], cubes: [
        { from: [-4,0,-7], size: [2,1,7], uv: [8,24], inflate: 0, mirror: false } ] },
      { name: "ear_r", pivot: [0,8,1], rotation: [0,15,0], cubes: [
        { from: [-2.5,12,1], size: [2,5,1], uv: [52,0], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [0,4,-7], rotation: [-20,0,0], cubes: [
        { from: [-1.5,2.5,-9], size: [3,3,2], uv: [52,6], inflate: 0, mirror: false } ] },
    ],
  },
  cat: {
    size: [64,32],
    texture: "cat/tabby",
    variants: {"tabby":"cat/tabby","black":"cat/black","red":"cat/red","siamese":"cat/siamese","british_shorthair":"cat/british_shorthair","calico":"cat/calico","persian":"cat/persian","ragdoll":"cat/ragdoll","white":"cat/white","jellie":"cat/jellie","all_black":"cat/all_black"},
    parts: [
      { name: "head", pivot: [0,9,9], rotation: [0,0,0], cubes: [
        { from: [-2.5,7,7], size: [5,4,5], uv: [0,0], inflate: 0, mirror: false },
        { from: [-1.5,7.02,11], size: [3,2,2], uv: [0,24], inflate: 0, mirror: false },
        { from: [-2,11,7], size: [1,1,2], uv: [0,10], inflate: 0, mirror: false },
        { from: [1,11,7], size: [1,1,2], uv: [6,10], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,12,10], rotation: [90,0,0], cubes: [
        { from: [-2,-7,12], size: [4,16,6], uv: [20,0], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [1.1,9.9,5], rotation: [0,0,0], cubes: [
        { from: [0.1,-0.1,3], size: [2,10,2], uv: [40,0], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-1.1,9.9,5], rotation: [0,0,0], cubes: [
        { from: [-2.1,-0.1,3], size: [2,10,2], uv: [40,0], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [1.1,6,-5], rotation: [0,0,0], cubes: [
        { from: [0.1,0,-8], size: [2,6,2], uv: [8,13], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-1.1,6,-5], rotation: [0,0,0], cubes: [
        { from: [-2.1,0,-8], size: [2,6,2], uv: [8,13], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [0,9,-8], rotation: [51.566,0,0], cubes: [
        { from: [-0.5,1,-9], size: [1,8,1], uv: [0,15], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [0,4,-14], rotation: [99,0,0], cubes: [
        { from: [-0.5,-4,-15], size: [1,8,1], uv: [4,15], inflate: 0, mirror: false } ] },
    ],
  },
  wolf: {
    size: [64,32],
    texture: "wolf/wolf",
    variants: {"pale":"wolf/wolf","black":"wolf/wolf_black","ashen":"wolf/wolf_ashen","chestnut":"wolf/wolf_chestnut","rusty":"wolf/wolf_rusty","snowy":"wolf/wolf_snowy","spotted":"wolf/wolf_spotted","striped":"wolf/wolf_striped","woods":"wolf/wolf_woods"},
    parts: [
      { name: "head", pivot: [-1,10.5,7], rotation: [0,0,0], cubes: [
        { from: [-3,7.5,5], size: [6,6,4], uv: [0,0], inflate: 0, mirror: false },
        { from: [1,13.5,6], size: [2,2,1], uv: [16,14], inflate: 0, mirror: false },
        { from: [-3,13.5,6], size: [2,2,1], uv: [16,14], inflate: 0, mirror: false },
        { from: [-1.5,7.52,8], size: [3,3,4], uv: [0,10], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,10,-2], rotation: [90,0,0], cubes: [
        { from: [-3,3,-5], size: [6,9,6], uv: [18,14], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [-1,10,3], rotation: [90,0,0], cubes: [
        { from: [-4,7,-1], size: [8,6,7], uv: [21,0], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [0.5,8,-7], rotation: [0,0,0], cubes: [
        { from: [0.5,0,-8], size: [2,8,2], uv: [0,18], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-2.5,8,-7], rotation: [0,0,0], cubes: [
        { from: [-2.5,0,-8], size: [2,8,2], uv: [0,18], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [0.5,8,4], rotation: [0,0,0], cubes: [
        { from: [0.5,0,3], size: [2,8,2], uv: [0,18], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-2.5,8,4], rotation: [0,0,0], cubes: [
        { from: [-2.5,0,3], size: [2,8,2], uv: [0,18], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [-1,12,-10], rotation: [36,0,0], cubes: [
        { from: [-1,4,-11], size: [2,8,2], uv: [9,18], inflate: 0, mirror: false } ] },
    ],
  },
  fox: {
    size: [48,32],
    texture: "fox/fox",
    variants: {"red":"fox/fox","snow":"fox/snow_fox"},
    parts: [
      { name: "head", pivot: [-1,7.5,3], rotation: [0,0,0], cubes: [
        { from: [-4,3.5,2], size: [8,6,6], uv: [1,5], inflate: 0, mirror: false },
        { from: [2,9.5,6], size: [2,2,1], uv: [15,1], inflate: 0, mirror: false },
        { from: [-4,9.5,6], size: [2,2,1], uv: [8,1], inflate: 0, mirror: false },
        { from: [-2,3.5,8], size: [4,2,3], uv: [6,18], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,8,6], rotation: [90,0,0], cubes: [
        { from: [-3,-7,3.5], size: [6,11,6], uv: [24,15], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [-1,6.5,-7], rotation: [0,0,0], cubes: [
        { from: [1.001,0,-8], size: [2,6,2], uv: [4,24], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-5,6.5,-7], rotation: [0,0,0], cubes: [
        { from: [-3.001,0,-8], size: [2,6,2], uv: [13,24], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [-1,6.5,0], rotation: [0,0,0], cubes: [
        { from: [1.001,0,-1], size: [2,6,2], uv: [4,24], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-5,6.5,0], rotation: [0,0,0], cubes: [
        { from: [-3.001,0,-1], size: [2,6,2], uv: [13,24], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [-4,7,-9], rotation: [87,0,0], cubes: [
        { from: [-2,-2,-13], size: [4,9,5], uv: [30,0], inflate: 0, mirror: false } ] },
    ],
  },
  parrot: {
    size: [32,32],
    texture: "parrot/parrot_red_blue",
    variants: {"red":"parrot/parrot_red_blue","blue":"parrot/parrot_blue","green":"parrot/parrot_green","cyan":"parrot/parrot_yellow_blue","gray":"parrot/parrot_grey"},
    parts: [
      { name: "head", pivot: [0,8,0.5], rotation: [0,0,0], cubes: [
        { from: [-1,6.5,-0.5], size: [2,3,2], uv: [2,2], inflate: 0, mirror: false },
        { from: [-1,9.5,-0.5], size: [2,1,4], uv: [10,0], inflate: 0, mirror: false },
        { from: [-0.5,7.5,1.5], size: [1,2,1], uv: [11,7], inflate: 0, mirror: false },
        { from: [-0.5,7.75,2.45], size: [1,2,1], uv: [16,7], inflate: -0.01, mirror: false } ] },
      { name: "head", pivot: [0,9.5,2.5], rotation: [-15,0,0], cubes: [
        { from: [0,9.5,-1.5], size: [0,5,4], uv: [2,18], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,7.5,1], rotation: [28.287,0,0], cubes: [
        { from: [-1.5,1.5,-0.5], size: [3,6,3], uv: [2,8], inflate: 0, mirror: false } ] },
      { name: "wing_l", pivot: [1.5,4.6,0.8], rotation: [-40,180,0], cubes: [
        { from: [1,2.1,-0.7], size: [1,5,3], uv: [19,8], inflate: 0, mirror: false } ] },
      { name: "wing_r", pivot: [-1.5,4.6,0.8], rotation: [-40,180,0], cubes: [
        { from: [-2,2.1,-0.7], size: [1,5,3], uv: [19,8], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [1,2,1], rotation: [-1.713,0,0], cubes: [
        { from: [-1.5,0,0.5], size: [1,2,1], uv: [14,18], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-1,2,1], rotation: [-1.713,0,0], cubes: [
        { from: [0.5,0,0.5], size: [1,2,1], uv: [14,18], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [0,2.9,-1.2], rotation: [58.155,0,0], cubes: [
        { from: [-1.5,-0.1,-1.2], size: [3,4,1], uv: [22,1], inflate: 0, mirror: false } ] },
    ],
  },
  horse: {
    size: [64,64],
    texture: "horse/horse_brown",
    variants: {"white":"horse/horse_white","creamy":"horse/horse_creamy","chestnut":"horse/horse_chestnut","brown":"horse/horse_brown","black":"horse/horse_black","gray":"horse/horse_gray","dark_brown":"horse/horse_darkbrown"},
    parts: [
      { name: "head", pivot: [0,22,9], rotation: [30,0,0], cubes: [
        { from: [-2.05,16,4], size: [4,12,7], uv: [0,35], inflate: 0, mirror: false },
        { from: [-3,28,4], size: [6,5,7], uv: [0,13], inflate: 0, mirror: false },
        { from: [-2,28,11], size: [4,5,5], uv: [0,25], inflate: 0, mirror: false },
        { from: [-1,17,2], size: [2,16,2], uv: [56,36], inflate: 0, mirror: false } ] },
      { name: "ear_l", pivot: [0,22,9], rotation: [30,0,0], cubes: [
        { from: [0.55,33,4.01], size: [2,3,1], uv: [19,16], inflate: 0, mirror: false } ] },
      { name: "ear_r", pivot: [0,22,9], rotation: [30,0,0], cubes: [
        { from: [-2.55,33,4.01], size: [2,3,1], uv: [19,16], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,13,-6], rotation: [0,0,0], cubes: [
        { from: [-5,11,-11], size: [10,10,22], uv: [0,32], inflate: 0.05, mirror: false } ] },
      { name: "leg_fl", pivot: [4,10,9], rotation: [0,0,0], cubes: [
        { from: [1,0,6.9], size: [4,11,4], uv: [48,21], inflate: 0, mirror: true } ] },
      { name: "leg_fr", pivot: [-4,10,9], rotation: [0,0,0], cubes: [
        { from: [-5,0,6.9], size: [4,11,4], uv: [48,21], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [4,10,-8], rotation: [0,0,0], cubes: [
        { from: [1,0,-11], size: [4,11,4], uv: [48,21], inflate: 0, mirror: true } ] },
      { name: "leg_br", pivot: [-4,10,-8], rotation: [0,0,0], cubes: [
        { from: [-5,0,-11], size: [4,11,4], uv: [48,21], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [0,21,-11], rotation: [30,0,0], cubes: [
        { from: [-1.5,7,-15], size: [3,14,4], uv: [42,36], inflate: 0, mirror: false } ] },
    ],
  },
  frog: {
    size: [48,48],
    texture: "frog/temperate_frog",
    variants: {"temperate":"frog/temperate_frog","warm":"frog/warm_frog","cold":"frog/cold_frog"},
    parts: [
      { name: "head", pivot: [0,4,-3], rotation: [0,0,0], cubes: [
        { from: [-3.5,5,-5], size: [7,0,9], uv: [23,13], inflate: 0, mirror: false },
        { from: [-3.5,3,-5], size: [7,3,9], uv: [0,13], inflate: 0, mirror: false } ] },
      { name: "head", pivot: [0,4,-3], rotation: [0,0,0], cubes: [
        { from: [-3.5,6,0], size: [3,2,3], uv: [0,0], inflate: 0, mirror: false },
        { from: [0.5,6,0], size: [3,2,3], uv: [0,5], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,2,-4], rotation: [0,0,0], cubes: [
        { from: [-3.5,1,-5], size: [7,3,9], uv: [3,1], inflate: 0, mirror: false },
        { from: [-3.5,3,-5], size: [7,0,9], uv: [23,22], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [4,3,2.5], rotation: [0,0,0], cubes: [
        { from: [3,0,0.5], size: [2,3,3], uv: [0,32], inflate: 0, mirror: false },
        { from: [0,0.01,-0.5], size: [8,0,8], uv: [18,40], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-4,3,2.5], rotation: [0,0,0], cubes: [
        { from: [-5,0,0.5], size: [2,3,3], uv: [0,38], inflate: 0, mirror: false },
        { from: [-8,0.01,-0.5], size: [8,0,8], uv: [2,40], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [3.5,3,-4], rotation: [0,0,0], cubes: [
        { from: [2.5,0,-6], size: [3,3,4], uv: [14,25], inflate: 0, mirror: false },
        { from: [1.5,0.01,-8], size: [8,0,8], uv: [2,32], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-3.5,3,-4], rotation: [0,0,0], cubes: [
        { from: [-5.5,0,-6], size: [3,3,4], uv: [0,25], inflate: 0, mirror: false },
        { from: [-9.5,0.01,-8], size: [8,0,8], uv: [18,32], inflate: 0, mirror: false } ] },
    ],
  },
  camel: {
    size: [128,128],
    texture: "camel/camel",
    variants: {"camel":"camel/camel"},
    parts: [
      { name: "head", pivot: [0,23,9], rotation: [0,0,0], cubes: [
        { from: [-2.5,39,24], size: [5,5,6], uv: [50,0], inflate: 0, mirror: false },
        { from: [-3.5,30,17], size: [7,14,7], uv: [21,0], inflate: 0, mirror: false },
        { from: [-3.5,22,5], size: [7,8,19], uv: [60,24], inflate: 0, mirror: false } ] },
      { name: "ear_l", pivot: [3,44,18.5], rotation: [0,0,45], cubes: [
        { from: [2.5,42.5,17.5], size: [3,1,2], uv: [45,0], inflate: 0, mirror: false } ] },
      { name: "ear_r", pivot: [-3,44,18.5], rotation: [0,0,-45], cubes: [
        { from: [-5.5,42.5,17.5], size: [3,1,2], uv: [67,0], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,20,-10.5], rotation: [0,0,0], cubes: [
        { from: [-7.5,20,-14], size: [15,12,27], uv: [0,25], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,32,-0.5], rotation: [0,0,0], cubes: [
        { from: [-4.5,32,-6], size: [9,5,11], uv: [74,0], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [4.9,23,10], rotation: [0,0,0], cubes: [
        { from: [2.3,0,7], size: [5,21,5], uv: [0,0], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-4.9,23,9.5], rotation: [0,0,0], cubes: [
        { from: [-7.3,0,7], size: [5,21,5], uv: [0,26], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [4.9,23,-10.5], rotation: [0,0,0], cubes: [
        { from: [2.3,0,-13], size: [5,21,5], uv: [58,16], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-4.9,23,-10.5], rotation: [0,0,0], cubes: [
        { from: [-7.3,0,-13], size: [5,21,5], uv: [94,16], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [0,29,-14], rotation: [5,0,0], cubes: [
        { from: [-1.5,15,-14], size: [3,14,0], uv: [122,0], inflate: 0, mirror: false } ] },
    ],
  },
  llama: {
    size: [128,64],
    texture: "llama/creamy",
    variants: {"creamy":"llama/creamy","white":"llama/white","brown":"llama/brown","gray":"llama/gray"},
    parts: [
      { name: "head", pivot: [0,17,6], rotation: [0,0,0], cubes: [
        { from: [-2,27,7], size: [4,4,9], uv: [0,0], inflate: 0, mirror: false },
        { from: [-4,15,6], size: [8,18,6], uv: [0,14], inflate: 0, mirror: false },
        { from: [1,33,8], size: [3,3,2], uv: [17,0], inflate: 0, mirror: false },
        { from: [-4,33,8], size: [3,3,2], uv: [17,0], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,19,-2], rotation: [90,0,0], cubes: [
        { from: [-6,11,-5], size: [12,18,10], uv: [29,0], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [3.5,14,-6], rotation: [0,0,0], cubes: [
        { from: [1.5,0,-8], size: [4,14,4], uv: [29,29], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-3.5,14,-6], rotation: [0,0,0], cubes: [
        { from: [-5.5,0,-8], size: [4,14,4], uv: [29,29], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [3.5,14,5], rotation: [0,0,0], cubes: [
        { from: [1.5,0,3], size: [4,14,4], uv: [29,29], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-3.5,14,5], rotation: [0,0,0], cubes: [
        { from: [-5.5,0,3], size: [4,14,4], uv: [29,29], inflate: 0, mirror: false } ] },
    ],
  },
  turtle: {
    size: [128,64],
    texture: "turtle/big_sea_turtle",
    variants: {"turtle":"turtle/big_sea_turtle"},
    parts: [
      { name: "head", pivot: [0,5,10], rotation: [0,0,0], cubes: [
        { from: [-3,1,7], size: [6,5,6], uv: [3,0], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,13,10], rotation: [90,0,0], cubes: [
        { from: [-9.5,-10,14], size: [19,20,6], uv: [7,37], inflate: 0, mirror: false },
        { from: [-5.5,-8,20], size: [11,18,3], uv: [31,1], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [3.5,2,-11], rotation: [0,0,0], cubes: [
        { from: [1.5,1,-21], size: [4,1,10], uv: [1,12], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-3.5,2,-11], rotation: [0,0,0], cubes: [
        { from: [-5.5,1,-21], size: [4,1,10], uv: [1,23], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [5,3,4], rotation: [0,0,0], cubes: [
        { from: [5,2,1], size: [13,1,5], uv: [27,24], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-5,3,4], rotation: [0,0,0], cubes: [
        { from: [-18,2,1], size: [13,1,5], uv: [27,30], inflate: 0, mirror: false } ] },
    ],
  },
  armadillo: {
    size: [64,64],
    texture: "armadillo",
    variants: {"armadillo":"armadillo"},
    parts: [
      { name: "head", pivot: [0,5,7], rotation: [-22.5,0,0], cubes: [
        { from: [-1.5,1,6], size: [3,5,2], uv: [43,15], inflate: 0, mirror: false } ] },
      { name: "ear_l", pivot: [1.5,6,7.6], rotation: [10.805,-22.14,-4.114], cubes: [
        { from: [1.5,4,7.6], size: [2,5,0], uv: [47,10], inflate: 0, mirror: false } ] },
      { name: "ear_r", pivot: [-1.5,6,7.6], rotation: [10.805,22.14,4.114], cubes: [
        { from: [-3.5,4,7.6], size: [2,5,0], uv: [43,10], inflate: 0, mirror: false } ] },
      { name: "body", pivot: [0,3,-4], rotation: [0,0,0], cubes: [
        { from: [-4,2,-6], size: [8,8,12], uv: [0,20], inflate: 0.3, mirror: false },
        { from: [-4,2,-6], size: [8,8,12], uv: [0,40], inflate: 0, mirror: false } ] },
      { name: "leg_fl", pivot: [2,3,4], rotation: [0,0,0], cubes: [
        { from: [1,0,3], size: [2,3,2], uv: [42,43], inflate: 0, mirror: false } ] },
      { name: "leg_fr", pivot: [-2,3,4], rotation: [0,0,0], cubes: [
        { from: [-3,0,3], size: [2,3,2], uv: [51,43], inflate: 0, mirror: false } ] },
      { name: "leg_bl", pivot: [2,3,-4], rotation: [0,0,0], cubes: [
        { from: [1,0,-5], size: [2,3,2], uv: [42,31], inflate: 0, mirror: false } ] },
      { name: "leg_br", pivot: [-2,3,-4], rotation: [0,0,0], cubes: [
        { from: [-3,0,-5], size: [2,3,2], uv: [51,31], inflate: 0, mirror: false } ] },
      { name: "tail", pivot: [0,6,-5], rotation: [29,0,0], cubes: [
        { from: [-0.5,0.086,-6.093], size: [1,6,1], uv: [44,53], inflate: 0, mirror: false } ] },
    ],
  },
};

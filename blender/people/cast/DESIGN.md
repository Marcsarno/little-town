# The side cast: design notes (grown-ups first, kids below)

Four invented grown-ups for Little Town (not likenesses of anyone), made to the same toy-line
style as the family built from the user's sheets: big round heads (head with hair about a
quarter of the height for a grown-up), large dark glossy eyes with one big highlight at the
viewer's upper left and a lash line, short soft brows raised at the inner end (never stern from
above), a small curved smile, blush, ears with a dish; chunky toy hands with a thumb and grooved
fingers; big rounded shoes on a pale sole; clothes as thick soft layers with real hems, collars,
cuffs and seams; matte clay/vinyl surface, soft baked occlusion, no outlines.

Family palettes they must sit beside: Dad olive / grey / brown, Mom slate blue / olive / brown,
Djadju royal blue / navy / red, Babcia cream / coral / raspberry / navy, Arianna coral / denim /
red. Skin on the family is warm peach. The cast spreads skin tone, age, height, build and hair
shape so each one reads at a glance at 100 px from the game camera (50 degrees down).

| id | name | height | age, build | skin | hair (silhouette from above) | outfit |
|---|---|---|---|---|---|---|
| `coach_dojo` | Coach Rafa | 1.68 | about 40, broad, sturdy, square | warm tan | short dark curls, rounded close crop | navy gi, black belt with red bar, barefoot |
| `teacher` | Ms. Nora | 1.55 | about 30, slim-average, upright | light | dark brown chin bob with a side fringe; round glasses | sky-blue cardigan over a white collar, plum skirt, plum flats |
| `coach_tennis` | Coach Theo | 1.74 | mid 20s, tall, long-limbed athlete | deep brown | short black hair under a white visor with a green brim | mint polo with white collar, navy shorts, white socks and trainers, wristbands |
| `clerk` | Pippa | 1.52 | early 20s, short and round | medium brown | lavender-pink hair in two space buns | cream-and-coral striped tee, pink apron with a pocket of squishies, denim cropped trousers, yellow sneakers |

## coach_dojo: Coach Rafa
"A calm bear of a man: wide square shoulders, a thick neck, a kind wide smile under short dark
curls, a navy gi tied with a worn black belt, bare feet planted wide."
- Silhouette: the broadest of the four, a near-rectangle torso (gi jacket hangs straight to the
  upper thigh), wide gi trousers ending above the ankle, big bare feet. Clean-shaven (Dad has the
  beard), heavy friendly brows high and soft.
- Hair: a rounded cap of short tight curls (bumpy surface, low hairline at the temples, short at
  the back and sides).
- Gi: jacket with the wide lapel band (thick, stitched) running from behind the neck down and
  crossing left over right, overlapped front panel, wide three-quarter sleeves with a thick cuff,
  skirt with a hem band and side slits; a small round patch on his left chest; trousers with a
  thick hem band. Black belt: thick band twice round, a square knot at the front, two tails
  hanging, one red bar near the end of each tail (the dojo's belt rack draws the black belt's bar
  red).
- Palette (from `src/places/dojo/data.ts` COACH): gi navy `#2C3A66`, lapel stitching a lighter
  navy `#3D4C80`, belt near-black `#26222A`, bar red `#C8343A`, skin `#D9A07A`, hair `#2A2024`,
  patch cream `#F3E6CE` with a red dot.

## teacher: Ms. Nora
"Warm and tidy: a neat dark bob, round glasses, a sky-blue cardigan buttoned over a white
collar, a book-lover's smile."
- Silhouette: the slimmest grown-up; a clean bell shape: rounded bob, narrow shoulders, the
  A-line skirt flaring to just below the knee, slim legs in plum tights, small flat shoes.
- Head: oval, softer chin than Mom; round thin-rimmed glasses (plum frames) sitting on the
  nose, kept thin so the eyes stay big and readable; soft brows, rosy cheeks.
- Hair: dark brown bob to the jaw, side part on her right, a swept fringe, the ends curling in
  under the jaw; lighter sheen band.
- Clothes: cardigan with a thick ribbed hem band, cuffs and button band, five buttons, a
  small apple pin on the left chest; a white rounded Peter Pan collar on top; skirt with a
  waistband; tights; Mary-Jane style flats with a strap.
- Palette (the school stand-in: `src/places/school/scene.ts`): cardigan `#7AA7E0`, skirt
  `#4A3F63`, shoes `#4A2F3C`, skin `#E9B998`, hair `#3B2A2A`, collar `#FBF5EC`, glasses `#6A3A5A`,
  apple `#E0483E`.

## coach_tennis: Coach Theo
"Tall, easy and sunny: a white visor with a green brim over short black hair, a big grin, a
mint polo, navy shorts, long legs and bright white trainers."
- Silhouette: the tallest; long legs, narrow hips, a slight V torso, the visor brim sticking
  out front as the head's mark from above.
- Head: a longer oval face, a strong friendly smile, short black hair (close cap with a soft
  hairline and a little more height on top, coming out above the visor band).
- Clothes: polo with a folded collar, a three-button placket, short sleeves with ribbed cuff
  bands, a hem with side vents worn out over the shorts; shorts with a waistband and side
  stripes; white crew socks; trainers with a green side stripe and pale soles; white
  wristbands.
- Palette: polo `#8FD3B4`, collar and wristbands `#FAF8F2`, shorts `#2F3D5E`, visor `#FAF8F2`
  with brim `#2E8C64`, shoes `#F7F4EE` with stripe `#2E8C64`, skin `#7A4B33`, hair `#1E1614`.

## clerk: Pippa
"The squishy shop's keeper: small and round, lavender-pink space buns, freckles, a striped tee
and a bubble-gum apron whose big front pocket is stuffed with squishies."
- Silhouette: the shortest and roundest; two buns on top of the head (unmistakable from above),
  a round apron front, short legs, chunky yellow sneakers.
- Head: the roundest face of the four, full cheeks, freckles on the nose and cheeks, a wide open
  smile.
- Hair: lavender-pink, smooth cap with a centre part and a short fringe, two round buns twisted
  (spiral grooves) with mint scrunchies.
- Clothes: tee with cream and coral stripes, short sleeves with a hem; apron (bib with a rounded
  top, neck strap, waist ties with a bow at the back, a big kangaroo pocket holding three
  squishies: a peach bun, a mint cat, a yellow star); cropped denim trousers with turned-up
  cuffs; yellow sneakers with white soles and laces.
- Palette: hair `#C9A3E0`, scrunchie `#7FD6C2`, tee cream `#FFF1DC` and coral `#F28A72`, apron
  `#F59AB8`, denim `#5D6FA3`, sneakers `#FFD35A` with soles `#FFF6E6`, skin `#C68A62`,
  freckles `#9A5A3C`.

## Props
The contract's hand sockets (`socket_hand_R`, `socket_hand_L`) can hold props, but a prop is a
separate GLB outside these four files' paths: hands are left empty. The tennis racket and a
squishy to hand out are for whoever owns the tennis and shop code (the shop already has the 24
squishy models).

# The kid side cast

Six invented kids from Arianna's class and her jiu-jitsu class, built on `kidbody.py` (class `Kid`):
Arianna's own proportions at 1.20 m (head with hair about 40 % of the height, short limbs, round tummy,
chunky toy hands and feet), her eye, brow and mouth layout, so they stand beside her as classmates, not
shrunken grown-ups. Each kid differs in face shape (cheeks, jaw, nose), hair silhouette from above, skin
and eye colour. Two outfits in the base class: `casual` (tee with rib hem and collar, trousers or shorts,
sneakers) and `gi` (white kids' gi: jacket with lapels, side slits and three-quarter sleeves, trousers to just
above the ankle, belt with knot and tails, bare feet). Gi cloth is `#EFEBE4` with `#E4DED4` lapels: white with a
warm grey cast, so it keeps its folds after tone mapping.

**The belt** of every gi kid is its own material named exactly `belt` (base colour white, roughness as the
matte cloth, vertex colour white times baked occlusion). Nothing else uses it; the dojo recolours it with
`material.color` for the ranks. `make.py` tags the faces of the part named `belt` before the library joins
the parts and moves them to that material after (the library itself is unchanged).

| id | name | height | look | hair (from above) | outfit |
|---|---|---|---|---|---|
| `classmate_maya` | Maya | 1.18 | warm brown skin `#C08058`, round full cheeks, brown eyes | two big round puffs with pink ties, centre part | yellow tee `#F5C453` with a coral heart, blue trousers `#3F6FB5` with lighter turned-up cuffs, white sneakers with pink laces |
| `classmate_jo` | Jo | 1.22 | light skin `#F3CFB0`, blue-grey eyes, a touch longer face | sandy blond `#C29350`, zigzag fringe, **a cowlick that sticks up at the crown** (his one memorable thing; it reads from the game camera) | mint tee `#7FC8A9` with a white chest stripe, purple-blue shorts `#6A5ACD`, white socks, red sneakers `#E0566B` |
| `maya_gi` | Maya in her gi | 1.18 | the same head, hair and skin as `classmate_maya` (shared `MayaHead` class) | puffs | gi, belt, barefoot |
| `leo_gi` | Leo | 1.30 | tan skin `#D9A27E`, wider body (x1.07), head a little smaller for his size (x0.93) so he reads older; arched raised brows and a wide smile (kind) | near-black `#1F1A1A` short cut combed across from a part on his left | gi, belt, barefoot |
| `zoe_gi` | Zoe | 1.22 | fair skin `#F7D9C4`, green eyes, rosy cheeks | golden `#DDA33A` pulled back into a high ponytail with a purple scrunchie, two loose wisps by the ears | gi, belt, barefoot |
| `sam_gi` | Sam | 1.18 | deep brown skin `#7A4A32`, round cheeks, big grin, lighter lip colour so the smile reads | black `#151110` short coily crop (small round nubs) | gi, belt, barefoot |

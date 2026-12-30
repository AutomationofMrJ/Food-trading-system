# Kiwi load planner

Plan the next truck of fruit by looking, not by calculating.

![The planner in the morning: size 27 runs out before the truck lands, and 18 spots on the truck are still empty](docs/start.png)

Every block is a pallet. Its length is how many days it lasts, so a quick seller has short blocks and a slow one has long blocks.
Pull every row into the green, fill the truck, send the order.

![Four taps later: every size reaches the green, the truck is full and nothing gets too old](docs/ready.png)

## Start it

```
npm install
npm run dev      # open the link it shows
npm test
npm run build    # makes one file, dist/index.html, that opens with a double click
```

## How you work with it

1. **The big line on top** says what matters most right now, with a button that does it.
2. **Three kiwis** are the whole job. *Covered*: every size lasts until the next truck. *Full*: no empty spots. *Fresh*: nothing gets too old.
3. **Load pallets** in the way you like: tap a stack at a grower, tap a dashed pallet, or pull the end of a row. Tap a pallet on the truck to let two sizes share it.
4. **See what a change does.** Drag a truck to another day, tap a size and move a customer's sales, or switch on a what-if. Every row that changes gets an arrow with the days it won or lost.
5. **Order** writes a message for each grower. Mark it as ordered and you plan the next truck.

**New colleagues** start with *New here?*, a tour of five stops. *Practice* has six short levels that each teach one idea, such as sharing a pallet or a truck that is full by weight. Practice never touches the real plan.

## Your own numbers

The planner opens with sample data: the growers, customers and amounts are made up.

Go to *Numbers* and type, or copy a block from Excel and paste it in the first cell. It needs, per size: cases in store and how long they have been there, cases on their way, cases sold per day for each customer, and pallets ready at each grower.

What you type stays in your own browser. Nothing is sent anywhere, and a colleague does not see it.

## How it calculates

- A selling day is Monday to Saturday. A customer buys the same amount every selling day. Promos and extra sales come on top.
- The oldest fruit is sold first.
- A size is covered when it lasts until the next truck, plus 1 spare day.
- Fruit is too old 12 selling days after it lands.
- *Fill the gaps* helps the size that runs out first. When a full pallet of a slow size would get too old, it loads part of one and lets another size share it.
- *Fill the spots* adds what sells quickest, and stops before anything gets too old.
- It never loads more than a grower has, or more than the truck may weigh.

You can change the spare days, the days fruit stays good, the pallet spots and the weight limit under *Numbers*. The 12 days are a guess, so set your own.

| Used as a start | |
|---|---|
| Kiwi size | the number of kiwis in 3 kg, so a low number is a big kiwi |
| 3 kg tray | 240 on a pallet of 100 x 120 cm, 3.3 kg each with packaging |
| 10 kg box | 100 on a pallet of 100 x 120 cm, 10.6 kg each with packaging |
| Truck | 26 pallets, 22 t |
| Container, 40 ft reefer | 20 pallets, 27.7 t |

The weights with packaging are estimates. Check them with your growers, because a truck of kiwis is often full by weight before it is full by spots. They are in `src/engine/catalog.ts`, together with the cases per pallet.

Sources: sizes from [BFF](https://bff.lt/en/fruits-vegetables/kiwi-fruits), [Maison Berghman](https://maison-berghman.bio/en/nos-fruits-bio-corse/kiwi) and [Mercado Central](https://mercadocentral.gob.ar/sites/default/files/docs/FichaTecnica-Kiwi.pdf), pallets from [Poulis Group](https://poulisgroup.com/fruits/kiwis), truck from [CargoMarshal](https://cargomarshal.com/en/equipment/13-6m-reefer-trailer) and [Cargello](https://cargello.com/guides/european-trailer-dimensions-tautliner-mega-reefer-pallet-capacity), container from [Seaco](https://seacoglobal.com/?p=896) and [DSV](https://dsv.com/sea-freight/sea-container-description/reefer-containers).

## What it does not do yet

- No link with your stock or sales system.
- One plan per browser. Colleagues do not share a plan.
- No prices or margins, so it fills a truck with what sells quickest and not with what earns most.
- One kind of fruit at a time, on 100 x 120 cm pallets.

## Where things are

| | |
|---|---|
| `src/engine` | the calculation, without any screen |
| `src/state` | what a tap or a typed number does to the plan, undo, saving |
| `src/ui` | the screen |
| `tests` | tests for the calculation, the table and saving |

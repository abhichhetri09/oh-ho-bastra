# Admin handover

This is the day-to-day guide for running the Oh Ho Bastra shop. It is written for the people who add products, pack orders, and look after the store. Prices are in euros and already include 25.5% VAT. Shoppers see that on the product, in the bag, at checkout, and on the order.

## Sign in

1. Open the shop and sign in with an account that is an admin.
2. Go to `/admin`. Only an admin account can open it.
3. Use the menu on the left. On a phone, open it with the menu button.
4. Press `⌘K` on a Mac, or `Ctrl K` otherwise, to jump to a page by name.

If someone needs admin access, they must sign up first. Then an existing admin opens **Settings → Admins**, finds their account, and chooses **Make admin**. They get access the next time they sign in, or within about 15 minutes.

## How the catalog fits together

A product is the design shoppers see: name, description, photos, and category.

A blank is the plain piece you print on, such as one colour and size of a tee. Stock lives on the blank. Every product printed on that blank shares the same count. When any of those products sells, the blank goes down by one.

A variant is one buyable version of a product, such as Black / M. Each variant is printed on one blank, and has its own price.

The store lists a product only after it has a default variant. A saved product with no variants stays hidden from shoppers.

Set things up in this order the first time:

1. **Catalog → Options** — sizes, colours, and any other choices.
2. **Catalog → Categories** — where products sit in the shop menu.
3. **Catalog → Blanks** — the plain stock you hold.
4. **Catalog → Products** — the design, then its variants.

## Add a product

### Before you start

- The category must already exist, or you can create one from the product form.
- The garment and its blanks must already exist if you want to add every colour and size in one go.
- Have the photos ready. Use JPEG, PNG, WebP, or AVIF. Each file can be up to 10 MB. A product holds 1 to 5 photos. The first photo is the cover.

### Create the product

1. Open **Catalog → Products**.
2. Choose **Add product**.
3. Under **Details**, enter the **Name** and **Description**.
4. Under **Images**, choose **Add images** or drop the files in. Wait until uploading finishes. Use the arrows to put the cover first. Remove a photo with the cross.
5. Under **Features**, add up to 7 short lines, such as the fabric. These show under the description. This step is optional.
6. Under **Organisation**, choose the **Category**. **New category** creates one without leaving the page.
7. Under **Printed on**, choose the **Garment** this design is printed on. Tick the colours and sizes to add, then enter a **Selling price** for each ticked blank. **Select all** turns every blank on or off. **Use price for all** fills the ticked boxes, and you can change any of them after that. **Add another garment** adds a second garment the same way. Each garment list shows every garment. The same colour and size on another garment is a different blank, so it can be ticked too. A blank already ticked on the garment above is marked **Already chosen**. Create then adds one variant for each ticked blank, linked to that blank. Leave **Not yet** if you will add variants after the product is saved.
8. Under **Visibility**:
   - Leave **Active** on if the product should be shown and sold.
   - Turn **Featured** on if it should be picked for the home page.
9. Choose **Create product**.

The product is saved. If you chose a garment, its variants are already linked. If you left the garment for later, the page moves to its variants. Until it has a default variant, it is not in the shop.

On a saved product, **Printed on** can add another garment. Choose the garment, tick the blanks, enter their prices, and choose **Add variants**. A blank the product already has is marked **Already added**.

### Add the variants from a garment

Use this for a printed tee that comes in the colours and sizes of a garment you already stock.

1. On the product page, in **Variants**, choose **Add from garment**.
2. Choose the **Garment**.
3. Tick the colours and sizes to add. **Select all** turns every blank on or off. A blank the product already has is marked **Already added**.
4. Enter a **Selling price** for each ticked blank. **Use price for all** fills the ticked boxes, then you can change the ones that differ.
5. Choose **Add variants**.

The store then adds one variant for each ticked colour and size. Variants the product already has are left as they are. Each new variant uses the product photos until you give it its own.

If the garment list is empty, add the garment under **Catalog → Blanks** first.

### Add one variant by hand

Use this for a single extra size, or when the product is not made from a garment.

1. In **Variants**, choose **Add one variant** or **Add variant**.
2. Pick each option, such as size and colour. The values come from **Catalog → Options**.
3. Enter the **Price**.
4. Choose **Printed on blank**. The stock shown is the blank’s count, shared with every other print on it.
5. Optionally enter an **Offer price** and **Offer ends**.
6. Add variant photos if this version should look different. You can reuse the product photos.
7. Leave **Default** on for the version whose price and photos represent the product in the shop. The first variant is the default. Turning Default on for another variant replaces the current one.
8. Leave **Active** on if shoppers can choose and buy it.
9. Save the variant.

If the page says no variant is the default, edit one and switch **Default** on. Until then the shop does not list the product.

### Check it in the shop

1. On the product page, choose **View**. This appears when the product is Active.
2. Confirm the photos, price, colours, and sizes.
3. If it should stay off the shop for now, turn **Active** off and choose **Save changes**.

### Edit or hide a product later

1. Open **Catalog → Products**.
2. Search by name, or filter by status, category, or sale.
3. Click the row to open it. The checkbox selects it for a sale. The menu on the right can edit, open the shop page, or delete.
4. Change the details and choose **Save changes**.
5. To change a price, offer, photos, or default, click the variant row or use its menu and choose **Edit**.
6. To take a product off the shop without deleting it, turn **Active** off and save.

Deleting a product removes it and its variants for good, including photos and reviews. Past orders keep their own copy. Prefer hiding it when you may sell it again.

### Put products on sale

1. Open **Catalog → Products**.
2. Tick the products, including ones on other pages. The selection stays until you clear it.
3. Use the sale action to start or end the sale.

A sale price belongs to the variants. You can also set an offer on one variant from its edit dialog.

## Options

**Catalog → Options** holds the lists variants are picked from, such as Size and Colour.

1. Add a list if you need a new kind of option.
2. Add each value. A colour can have a swatch.
3. Changing a list does not rewrite variants that already exist. New variants use the updated list.

Add colours and sizes here before you create a garment.

## Categories

**Catalog → Categories** is the shop menu.

1. Choose **Add category** for a top-level group, such as Tees.
2. Use **Add subcategory** for a group inside it, such as Short sleeve.
3. Rename, move, or delete from the row actions.
4. Choose **Hide** to take a category out of the shop menu, or **Show** to put it back. A hidden category keeps its products, and its page still opens from a direct link.

A category shows in the menu once it has a visible product, or a subcategory that does, and it is not hidden. Every product needs a category.

## Blanks and stock

**Catalog → Blanks** is the plain stock. The page explains the three steps the first time you open it.

The top of the page shows **Total pieces** (every piece ever added), **Remaining pieces**, **Out of stock (< 4)** (colour and size items with fewer than 4 left), **Total blank spend**, and **Remaining stock value**. Spend is pieces purchased times each item's purchased price, when that price is set. **Purchased** is what one piece cost to buy. Remaining stock value is remaining pieces times the purchased price.

**Catalog → Blank stock** is the inventory view. It shows pieces in stock, pieces sold, pieces received, items under 4, shelf value, and spend. Each garment lists every colour and size with those counts, including the purchased price. Sold counts paid orders, after refunds that put stock back.

### Size guides

**Catalog → Blanks** holds the size charts shoppers open from a product page.

At the top, **Default size guide** is the chart used when a garment has none of its own. Leave it empty to keep the built-in oversized T-shirt chart. Upload a JPEG, PNG, WebP, or AVIF. **Replace chart** changes it. **Use built-in chart** goes back to the built-in one.

Set a garment’s **Size guide** in **New items**, in **Edit**, or by opening the garment. A tee and a hoodie of the same size are different charts. Leave a garment empty to use the store default. **Use store default** clears a garment chart. In **New items** or **Edit**, the chart saves with the other changes.

A product shows **Size guide** only when it has a size to pick. The chart follows the selected garment. A missing chart never stops a sale.

### Add a garment

Use this when the piece comes in several colours or sizes.

1. Choose **New items**.
2. Name it, for example Classic tee.
3. Optionally upload a **Size guide** for this garment. Leave it empty to use the store default.
4. Tick every colour and size you keep. **Select all** ticks a whole list.
5. Under **Purchased price and stock**, enter what one piece of each colour and size costs you. This is not the product's selling price. Black can be €8.00 and White €11.00. **Use price for all** fills every box with the same price first, then you can change the ones that differ.
6. Enter the count for each colour and size. Black can be 5, White 3, and Green 10. **Use count for all** fills every box with the same number first, then you can change the ones that differ. An empty box is 0.
7. Save. The admin creates one blank for each colour and size, with the count you entered.

To add a colour or size later, or to change counts and purchased prices, open the garment and choose **Edit**. Set **How many** and the purchased price for each colour and size, including the ones already there, then save. A higher count is a new purchase. Spend uses each item's purchased price.

### Update counts

1. Open the garment. **Sort** orders the rows by size, by colour, or by both. Sizes follow the order on Catalog → Options.
2. Type the new number in the label, purchased price, or stock field. A higher stock count is a new purchase at the current purchased price.
3. Press Enter to save, or Esc to undo.

You can also change stock from **Catalog → Inventory**. That page lists every variant on sale, lowest stock first. Type a new count and press Enter. Because stock is shared, changing it there changes the blank, and every product printed on that blank.

The dashboard **Low stock** list shows variants with fewer than 4 left. Click one to open that variant. **Needs attention** counts blanks under 4 and links to the Blanks page filtered to those pieces. The second row of figures is purchases, the blank cost of what sold, gross profit, and gross margin for the same dates. **All** is every sale so far.

On **Catalog → Products**, each row shows the linked blank and that blank's stock. Use the blank filter to see products whose blank has fewer than 4 left, or products that are not linked to a blank.

## Orders

**Sales → Orders** is the packing list. **To ship** is the paid orders waiting to go out. Search by order number, such as `OHB-1042`, or by email. Guest orders are marked Guest.

Click a row to open the order.

1. If it says **Ready to ship**, pack the items.
2. Enter the tracking number if you have one. It is optional.
3. Choose **Mark shipped**. The customer is emailed.
4. When it arrives, choose **Mark delivered**.

Other actions:

- **Waiting for payment** means the customer is still at checkout. You can cancel that order. Unpaid checkouts also expire on their own, and the held stock goes back on sale.
- **Edit order** changes the email and the shipping address. On a paid order that has not shipped and has no refund, you can also change the items: quantity, size or colour, remove a line, or add another product. Stock follows the new lines. The order total is recalculated. Shipping, any discount, and the amount already paid stay as they are, so refund or collect the difference yourself. A cancelled or refunded order cannot be edited. Later emails go to the new address.
- **Refund** returns money through Stripe, in full or in part. You can choose whether to put the stock back. The customer is emailed.
- A shipped order’s tracking number can be corrected on the order page.

**Export CSV** on the orders page downloads the current list.

## Customers, reviews, and credit

- **Sales → Customers** lists shopper accounts. Click a row to see their orders, addresses, and reviews.
- **Catalog → Reviews** shows buyer reviews. **Hide** removes a review from the product page and from the rating. **Publish** puts it back.
- **Sales → Store credit** finds a customer’s credit. You can use it on an in-store bill after they read out the code emailed to them, or adjust the balance with a note.
- **Sales → Referrals** lists friends who ordered through a customer’s link, and whether the referrer’s credit has paid out.

## Coupons

**Sales → Coupons** holds discount codes. Shoppers enter the code in the bag. One code applies per order, including to sale prices.

1. Choose **New coupon**.
2. Enter the **Code**.
3. Choose `%` or `€` and enter the discount.
4. Optionally set a minimum order, start and end, a total number of uses, and once per customer.
5. Choose **Add coupon**.

Switch a code off to stop it without deleting it. A code that has been used cannot be deleted. An unpaid checkout holds a use until that checkout is cancelled or expires.

## Home page and store settings

### Home slides

**Store → Home slides** holds the home page pictures. The first slide that is on is the hero: shoppers see its picture, title, and line of copy. Later slides that are on show under it. With none on, the home page uses the default t-shirt photo and headline. The home page holds up to 8.

1. Choose **Add slide**.
2. Add one wide picture.
3. Enter the title and an optional line of copy.
4. Leave **Show on the home page** on, then save.
5. Use the arrows to change the order. The slide marked **Current hero** is the picture, title, and line of copy shoppers see at the top. Turn a slide off to keep it without showing it.

### Settings

**Store → Settings** opens these pages:

- **Store details** — the seller, Y-tunnus, and contact details shown in the footer, contact page, and legal pages.
- **Appearance** — theme, headline font, corners, and the header logo. Choosing a theme previews it. Save to show it to shoppers. The header uses the official wordmark until you upload a logo.
- **Announcement bar** — short messages across the top of the shop. Turn the bar off to hide the messages without deleting them.
- **Delivery** — one delivery price, and the order total from which delivery is free. The threshold uses the bag total after a discount code. You can also choose never to offer free delivery. The return window is how many days after delivery a plain tee can come back; the returns page, product pages, the top banner and Google’s product data follow it. Below the price, edit the Shipping & returns note and the returns and checkout lines on product pages. The first shipping sentence and perk follow the delivery price. A day count in that copy follows the return window.
- **Referrals** — the friend’s first-order discount, and the credit the referrer earns. A referral keeps the rule it was made under.
- **Admins** — every registered account. Make a shopper an admin, or remove an admin. You cannot remove yourself, and the last admin cannot be removed.

## Emails

**Store → Emails** lists order emails: confirmation, shipping, and refund. A failed send is retried for a while. If it still shows as failed, open **Emails**, filter to failed, and choose **Send again**.

The dashboard and the menu badge show how many emails have failed.

## Daily checklist

1. Open **Dashboard**. Check orders to ship, low stock, and failed emails.
2. Open **Orders → To ship**. Pack, add tracking, and mark each one shipped.
3. When a parcel arrives, mark the order delivered.
4. When new blanks arrive, update the counts in **Blanks** or **Inventory**.
5. Hide a product instead of deleting it when it is only paused.

## If something looks wrong

- A product is missing from the shop: it needs **Active** on, and a default variant that is also active.
- A size cannot be bought: that blank’s stock is 0, or the variant is inactive.
- Two designs share a sold-out size: they are printed on the same blank. Restock that blank.
- A new admin cannot open `/admin`: they must sign in again after they are made an admin.
- Photos will not upload: use JPEG, PNG, WebP, or AVIF, and keep each file at or under 10 MB.

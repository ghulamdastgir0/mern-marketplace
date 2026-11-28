# Manual Browser Test Checklist

Run against a configured local server and MongoDB instance. Leave the Pass/Fail column blank.

| # | Steps | Expected result | Pass/Fail |
|---|---|---|---|
| 1 | Sign up with a unique email and valid password. | Account is created and the user is available for sign-in. | |
| 2 | Sign in with the new account. | Sign-in succeeds, the session is stored as `{ token, user }`, and protected pages open. | |
| 3 | Open the profile page. | Profile loads through an authenticated Bearer request and displays the public profile fields. | |
| 4 | Create a shop while signed in. | The shop is created for the signed-in owner and appears in My Shops. | |
| 5 | Create a product in the shop. | The product is saved with valid quantity/price and appears in the shop/product list. | |
| 6 | Add the product to the cart and place an order. | Checkout validates stock, creates the order, decrements stock, and displays the order. | |
| 7 | Open an auction and place a bid through the socket. | The signed-in JWT authenticates the socket; the auction accepts a valid bid and broadcasts it to the auction room. | |
| 8 | Sign out. | The `jwt` session item is removed and the browser is redirected or shows the signed-out state. | |
| 9 | After sign-out, open a protected page or call a protected API. | The page/request does not authenticate from a stale session and redirects to sign-in or returns unauthorized. | |
| 10 | Sign in, wait for the JWT expiry or replace the session token with an expired/invalid token, then open a protected page. | The protected request returns 401, the stale session is cleared, and the browser returns to sign-in. | |

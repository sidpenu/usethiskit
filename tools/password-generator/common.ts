// SPDX-License-Identifier: AGPL-3.0-or-later
// Passwords that attackers try first. Written by hand for UseThisKit from what is widely known about the
// passwords people choose most: number runs, keyboard runs, "password" and its relatives, first names, teams,
// pets and swear-free favourites. It is not copied from a published list. Roughly the most common come first:
// a password's place in the list is used as how many guesses it takes to reach it.
//
// It is short on purpose. Anything built on these (a capital, a number at the end, letters swapped for
// look-alike numbers) is caught by strength.ts, as are runs, repeats, dates and everyday words.

export const COMMON_PASSWORDS: readonly string[] = `
123456 password 12345678 qwerty 123456789 12345 1234 111111 1234567 dragon
123123 baseball abc123 football monkey letmein shadow master 666666 qwertyuiop
123321 mustang 1234567890 michael 654321 superman 1qaz2wsx 7777777 121212 000000
qazwsx 123qwe killer trustno1 jordan jennifer zxcvbnm asdfgh hunter buster
soccer harley batman andrew tigger sunshine iloveyou 2000 charlie robert
thomas hockey ranger daniel starwars klaster 112233 george computer michelle
jessica pepper 1111 zxcvbn 555555 11111111 131313 freedom 777777 pass
maggie 159753 aaaaaa ginger princess joshua cheese amanda summer love
ashley nicole chelsea biteme matthew access yankees 987654321 dallas austin
thunder taylor matrix mobilemail mom monitor monitoring montana moon moscow
admin welcome login passw0rd password1 password123 qwerty123 qwerty1 1q2w3e4r 1q2w3e
1q2w3e4r5t 123abc abcd1234 abc12345 a1b2c3 a1b2c3d4 qwe123 q1w2e3r4 asdf asdfghjkl
asdf1234 zaq12wsx zaq1zaq1 qazwsxedc 1qazxsw2 changeme default guest root toor
administrator secret test test123 testing temp temp123 hello hello123 welcome1
letmein1 iloveyou1 lovely loveme flower angel angels babygirl butterfly purple
orange banana cookie chocolate jasmine hannah samantha sophie olivia emily
anthony william james john david richard joseph christopher alexander benjamin
nicholas justin brandon steven kevin jason ryan tyler jacob ethan
elizabeth sarah stephanie lauren rachel victoria natalie madison isabella charlotte
liverpool arsenal chelsea1 manchester barcelona juventus realmadrid cowboys lakers eagles
steelers patriots packers redsox broncos raiders giants warriors celtics rangers
pokemon naruto minecraft fortnite spiderman ironman starwars1 pikachu mario zelda
tinkerbell snoopy mickey garfield scooby bailey buddy lucky rocky max
bella daisy molly coco oscar simba tiger lion wolf eagle
diamond golden silver crystal rainbow sparkle unicorn mermaid phoenix legend
ninja samurai knight warrior wizard magic genius winner champion number1
whatever nothing something forever always never maybe please thankyou sorry
internet google facebook twitter instagram youtube samsung iphone android windows
mercedes ferrari porsche corvette toyota honda yamaha ducati harley1 camaro
guitar music piano drummer rockstar metallica nirvana slipknot eminem beatles
family friends mother father brother sister daughter grandma babyboy mylove
jesus heaven blessed faith grace hope peace spirit church christ
money dollar million rich business company office work school teacher
london paris newyork chicago boston texas florida california america canada
january february march april may june july august september october
november december monday friday sunday spring winter autumn midnight morning
qwert qwerty12 qwertyui asdfg zxcv poiuyt lkjhgf mnbvcx 0987654321 1029384756
147258369 741852963 963852741 123654 789456 456789 987654 135790 246810 102030
111222 112211 123123123 321321 696969 420420 314159 271828 007007 101010
aa123456 a123456 a12345 a123456789 1234qwer qwer1234 pass123 pass1234 passw0rd1 p@ssw0rd
p@ssword pa55word passwort motdepasse contrasena senha parola haslo wachtwoord heslo
`.trim().split(/\s+/);

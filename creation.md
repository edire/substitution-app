
Create an android app for managing substitutions in soccer.

The home screen should allow you to create a new team, choose a previously created team, or delete a team.

Within the team I should be able to add or remove players, as well as enter "start game" mode.

The "start game" feature should ask how many minutes between substitutions, then how many players are on the field, then show the list of players and ask if anyone should be marked absent.

The screen should then show the active players along with a start/sub, stop and reset timer buttons.  

start/sub button - The user should hit start/sub to start the game.  When the timer is already running and the user hits start/sub it should reset the timer, make the displayed substitutions, then start the timer again automatically.

When the timer runs out there should be a single beep noise and the background should change colors.

The display should show the players on the field on the top, the players on the bench on the bottom, and come up with a smart way to display who will be substituting in and out next.  All players on the bench should substitute in at the next sub unless there are more players on the bench than on the field.

At any time, the user should be able to touch a player's name and move them from bench to field or vice versa without affecting the timer.

The app should track total time played by player for the entire season, however the team screen should have the ability to reset all timers for the team.  When starting a new game, players with the least time should be prioritized to play on the field first, otherwise choose randomly.


Technology:
Use the most common technology stack for building an android app.  I will use a USB to plug my phone into my laptop for installing initially, although in the future I may want to build an apk.

Provide a readme.md that tells me how to run and test on my laptop, including all installs needed, as well as how to plug into my phone and install on my android phone.  Assume I have never built a mobile app before.
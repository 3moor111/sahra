/* "What's new": once after each update, a card for each change with a small animation, in the app's language.
 * Shown again from Settings > About. A fresh install of a release sees nothing (there is nothing "new" to it);
 * every new test build shows it once.
 * It counts as seen only once the person closes it (markSeen), so a start that never got to show it
 * (the app closed early, the screen covered) shows it again next time.
 * Add an entry to NOTES with every version that people should hear about.
 */
const WhatsNew = (() => {
  const SEEN_KEY = 'sahra.seenVersion';

  // Each change is a card: a small animation (a) that shows it, then a title and one sentence, per language.
  const NOTES = {
    '1.7.1': {
      items: [
        { a: 'smooth', s: 'bigfilm', ar: ['الأفلام الكبيرة بتشتغل على أندرويد', 'أفلام IPTV الأكبر من 2 جيجا كانت بتفضل سودا أو ترجع من الأول. دلوقتي بتفتح وبتكمّل من مكانها، والقنوات والشعارات أسرع.'], en: ['Big films play on Android', 'IPTV films over 2 GB stayed black or started over. Now they open and go on from where they were, and channels and logos load faster.'] },
        { a: 'smooth', s: 'wsfull', ar: ['ملء الشاشة في WATCH IT', 'على أندرويد، بقى فيه زرار ملء الشاشة جوه مشغّل WATCH IT، فشريط سهرة بيختفي من فوق الفيديو.'], en: ['Full screen on WATCH IT', "On Android, WATCH IT's player now has a full-screen button, so Sahra's bar leaves the video."] },
        { a: 'resume', s: 'wideart', ar: ['صور عريضة في IPTV وستارديما', '«أكمل المشاهدة» جوه IPTV وستارديما بقت بنفس الصور العريضة الكاملة اللي في الرئيسية.'], en: ['Wide pictures in IPTV and Stardima', 'Continue watching inside IPTV and Stardima now shows the same whole wide pictures as Home.'] },
        { a: 'home', s: 'forpicks', ar: ['أغنية وفيديو ليك في الرئيسية', 'بدل المغني والترند، البانر بقى بيرشح أغنية وفيديو من اللي بتسمعه وبتتفرج عليه.'], en: ['A song and a video for you', 'In place of the singer and the trend, the banner now suggests a song and a video from what you play and watch.'] },
      ],
    },
    '1.7.0': {
      items: [
        { a: 'together', s: 'onesahra', ar: ['سهرة TV بقت مع الباقي', 'تطبيق التلفزيون بقى بينزل مع الموبايل والكمبيوتر في نفس الإصدار، وأي جديد بيوصله معاهم.'], en: ['Sahra TV comes with the rest', 'The TV app now ships in the same release as the phone and computer apps, so it gets every change with them.'] },
        { a: 'together', s: 'tvqr', ar: ['ادخل على التلفزيون من أي موبايل', 'صوّر الكود اللي على التلفزيون بكاميرا أي موبايل، حتى الآيفون، وادخل بجوجل أو باسم مستخدم أو اعمل حساب جديد.'], en: ['Sign in on the TV from any phone', 'Scan the code on the TV with any phone camera, iPhone too, then use Google, a username, or make a new account.'] },
        { a: 'smooth', s: 'signsay', ar: ['الدخول بيقولك إيه الغلط', 'لو كتبت إيميل أو مسافة في اسم المستخدم، الزرار كان مش بيعمل حاجة. دلوقتي بتظهر رسالة بالمطلوب.'], en: ['Sign-in says what is wrong', 'An email or a space in the username made the button do nothing. Now a message says what is needed.'] },
        { a: 'smooth', s: 'updfit', ar: ['بطاقة التحديث مظبوطة', 'على ويندوز وماك، الكلام وزرار الإغلاق بقوا جوه البطاقة.'], en: ['The update card fits', 'On Windows and Mac, its words and close button now stay inside the card.'] },
        { a: 'resume', s: 'wideart', ar: ['صور «أكمل المشاهدة» بقت كاملة', 'الملصقات الطولية كانت بتتقص. دلوقتي بتظهر صورة عرضية للعمل، ولو مفيش بيظهر الملصق كله.'], en: ['Whole pictures in Continue watching', 'Tall posters were cut off. Now a wide picture of the title shows, or the whole poster if there is none.'] },
      ],
    },
    '1.6.2': {
      items: [
        { a: 'home', s: 'sdback', ar: ['ستارديما رجعت تشتغل', 'موقع ستارديما اتغير، فالأفلام والمسلسلات مكنتش بتظهر. دلوقتي رجعت، وقايمتك زي ما هي.'], en: ['Stardima works again', 'The Stardima site changed, so films and series stopped showing. They are back, and your list is as it was.'] },
      ],
    },
    '1.6.1': {
      items: [
        { a: 'music', s: 'carlist', ar: ['العربية بتشغّل الأغنية اللي دوست عليها', 'في أندرويد أوتو، لو القايمة اتغيرت كانت ممكن تشتغل أغنية تانية. دلوقتي بتشتغل اللي قدامك.'], en: ['The car plays the song you tap', 'In Android Auto, a changed list could start another song. Now it plays the one you see.'] },
        { a: 'music', s: 'carfull', ar: ['القوايم الطويلة بتفتح أسرع في العربية', 'قايمة فيها ألف أغنية بقت تفتح على طول، والبحث بالصوت بيقول لو ملقاش حاجة.'], en: ['Long lists open faster in the car', 'A list of a thousand songs now opens at once, and voice search says when it finds nothing.'] },
        { a: 'music', s: 'offnext', ar: ['التالي من غير نت مش بيقطع', 'من غير إنترنت، «التالي» بيروح لأغنية متحملة، ولو مفيش بيكمّل اللي شغال.'], en: ['Next keeps playing offline', 'With no internet, Next goes to a downloaded song, or keeps the current one playing.'] },
        { a: 'home', s: 'tvhome', ar: ['سهرة TV: الأقسام قدامك على طول', 'أقسام سهرة الأساسية بقت فوق «متابعة المشاهدة»، زي الموبايل والكمبيوتر.'], en: ['Sahra TV: the main sections come first', 'The main sections are now above Continue watching, as on the phone and computer.'] },
        { a: 'tiles', s: 'tvfocus', ar: ['سهرة TV: اختيار أوضح بالريموت', 'بدل الإطار الأصفر، اللي واقف عليه بيتملي ويكبر، والصور حواليها خط أبيض رفيع.'], en: ['Sahra TV: a clearer remote selection', 'Instead of the yellow frame, what you are on fills and grows, and pictures get a thin white line.'] },
      ],
    },
    '1.6.0': {
      items: [
        { a: 'smooth', s: 'opensold', ar: ['سهرة بتفتح على أندرويد 12 والأقدم', 'الإصدار اللي فات كان بيقفل أول ما يفتح على الأجهزة دي. دلوقتي بيفتح عادي.'], en: ['Sahra opens on Android 12 and older', 'The last version closed as soon as it opened on these devices. Now it opens as it should.'] },
        { a: 'music', s: 'musichome', ar: ['صفحة موسيقى على ذوقك', 'مكسات من اللي بتسمعه، ومفضلات نسيتها، وفنانينك المفضلين، كلهم في أول صفحة.'], en: ['A music page made for you', 'Mixes from what you play, favourites you forgot and your favourite artists, all on the first page.'] },
        { a: 'music', s: 'songsearch', ar: ['دوّر بأي كتابة', 'اكتب اسم الأغنية بالعربي أو الإنجليزي أو الفرانكو، وحتى لو فيه غلطة بسيطة هتلاقيها. وشغال جوه قوايمك كمان.'], en: ['Search any way you write', 'Type a song in Arabic, English or Franco, even with a small mistake, and find it. It works inside your playlists too.'] },
        { a: 'music', s: 'listsync', ar: ['قوايمك زي يوتيوب بالظبط', 'لما تربط حسابك، أغاني قوايمك بتتحفظ على يوتيوب بنفس ترتيبها. وجنب كل قايمة مكتوب لو فيه أغاني ناقصة.'], en: ['Your playlists match YouTube', 'With your account linked, the songs in your playlists are kept on YouTube in the same order. Each list says if any are missing.'] },
        { a: 'resume', s: 'heard', ar: ['سجل واحد لكل اللي سمعته', 'اللي سمعته في سهرة وعلى يوتيوب في سجل واحد، ومش بيقف عند عدد معين.'], en: ['One history of what you heard', 'What you played in Sahra and on YouTube is in one history, with no set limit.'] },
        { a: 'together', s: 'insync', ar: ['الأغنية ماشية سوا في الغرفة', 'فرق الصوت بين الأجهزة بيقل لحد ما تسمعوا مع بعض، ولو النت قطع ورجع الأغنية بتكمّل من مكانها.'], en: ['Songs stay together in a room', 'The gap between devices closes until you hear it together, and if the connection drops the song goes on from its place.'] },
        { a: 'resume', s: 'jumpon', ar: ['التقديم والترجيع بيكمّل على طول', 'على أندرويد، الفيلم أو الأغنية المحفوظة كانت ممكن تقف بعد ما تقدّم أو ترجّع. دلوقتي بتكمّل من المكان اللي اخترته.'], en: ['Jumps play on', 'On Android, a film or a saved song could stand still after you moved forward or back. Now it goes on from the place you chose.'] },
      ],
    },
    '1.5.0': {
      items: [
        { a: 'home', s: 'ytnew', ar: ['يوتيوب بشكل جديد', 'صفحة رئيسية بمقترحاتك، وآخر فيديو ما كملتوش قدامك بصورة كبيرة، وأقسام واضحة للشورتس والاشتراكات والسجل والمكتبة. وبتفتح أسرع.'], en: ['A new YouTube', 'A home page with your suggestions, the last video you did not finish in a big picture on top, and clear places for Shorts, Subscriptions, History and Library. It opens faster too.'] },
        { a: 'resume', s: 'ythistory', ar: ['سجل يوتيوب جوه سهرة', 'اربط حساب يوتيوب، واللي اتفرجت عليه هناك هتلاقيه في سجل سهرة، وتكمّله من مكانه. الفيديوهات اللي بتشغلها في سهرة لسه مش بتتسجل في سجل يوتيوب.'], en: ['Your YouTube history in Sahra', 'Link your YouTube account and what you watched there appears in Sahra’s history, ready to go on from where you stopped. Videos you play in Sahra are still not added to YouTube’s own history.'] },
        { a: 'resume', s: 'keepall', ar: ['سجل المشاهدة بيفضل كله', 'سجل المشاهدة مبقاش يقف عند عدد معين. انزل فيه وهتلاقي القديم مع الجديد.'], en: ['Your whole watch history', 'Watch history no longer stops at a set number. Scroll down and the old is there with the new.'] },
        { a: 'tabs', s: 'ytmenu', ar: ['قايمة على كل فيديو', 'دوس على النقط التلاتة: ضيفه للمشاهدة لاحقًا، احفظه في قايمة، شغّله في غرفة، أو قول ليوتيوب إنه مش مهم ليك.'], en: ['A menu on every video', 'Press the three dots: watch it later, save it to a playlist, play it in a room, or tell YouTube you are not interested.'] },
        { a: 'smooth', s: 'ytturn', ar: ['يوتيوب أريح على الموبايل', 'ملء الشاشة بيلف الفيديو العريض لوحده. ولما تلف الموبايل، التفاصيل والتعليقات بتيجي جنب الفيديو.'], en: ['YouTube is easier on a phone', 'Full screen turns a wide video on its side by itself. Turn the phone and the details and comments sit beside the video.'] },
      ],
    },
    '1.4.2': {
      items: [
        { a: 'music', s: 'importfull', ar: ['قايمة أنغامي بتتنقل كاملة', 'استيراد قايمة من أنغامي بقى يقرا كل أغانيها، بدل ما يقف عند أول 30. لو عندك قايمة اتنقلت ناقصة، استوردها تاني.'], en: ['Anghami playlists import whole', 'Importing an Anghami playlist now reads all its songs instead of stopping at the first 30. If one came through short, import it again.'] },
      ],
    },
    '1.4.1': {
      items: [
        { a: 'tiles', s: 'removed', ar: ['قسم Streaming اتشال', 'شيلنا قسم الأفلام والمسلسلات بالإضافات. مربع المنصات رجع اسمه Streaming زي الأول، وباقي سهرة زي ما هي.'], en: ['The Streaming section is gone', 'The films and series section with addons has been removed. The platforms tile is called Streaming again, and the rest of Sahra is unchanged.'] },
      ],
    },
    '1.2.4': {
      items: [
        { a: 'music', s: 'carfull', ar: ['القايمة كاملة في العربية', 'قوايم التشغيل في أندرويد أوتو بقت تظهر بكل أغانيها لحد 1000 أغنية، بدل ما تقف عند 150. افتح سهرة على الموبايل مرة بعد التحديث.'], en: ['Whole playlists in the car', 'Playlists on Android Auto now show all their songs, up to 1000, instead of stopping at 150. Open Sahra on the phone once after updating.'] },
        { a: 'tabs', s: 'musicchip', ar: ['الأغاني ليها تبويبها', '«الكل» في كمّل المشاهدة بقى للأفلام والمسلسلات والفيديوهات بس، والأغاني تلاقيها في تبويب الموسيقى.'], en: ['Songs have their own chip', '“All” in Continue watching is now for films, series and videos only. Your songs are under the Music chip.'] },
      ],
    },
    '1.2.3': {
      items: [
        { a: 'music', s: 'backtolist', ar: ['الأغنية من الويدجت وترجع لقايمتك', 'لما تفتح شاشة الأغنية من الويدجت وتقفلها، بترجع لصفحة القايمة اللي الأغنية اتشغلت منها، مش للشاشة الرئيسية.'], en: ['Open a song from the widget, return to your playlist', 'When you open the song screen from the widget and close it, you land on the page the song was played from, not the home screen.'] },
        { a: 'music', s: 'carlist', ar: ['الأغاني من السيارة من البلايليست الصح', 'لما تشغّل أغنية من شاشة السيارة والتطبيق مقفول، التشغيل بقى يكمل من نفس القايمة اللي اخترتها بدل أغاني مقترحة، والقوايم في السيارة بتتحدّث أول ما تقفل التطبيق.'], en: ['Car music plays from the right playlist', 'Playing a song from the car screen while Sahra is closed now carries on inside the list you picked instead of suggested songs, and the car lists update as soon as you leave the app.'] },
        { a: 'tiles', s: 'widgetglass', ar: ['ويدجت بتصميم جديد', 'ويدجت الشاشة الرئيسية بقت زجاجية شفافة بلون كحلي ولمسة دهبية هادية.'], en: ['A new widget look', 'The home-screen widgets are now translucent navy glass with a soft gold accent.'] },
      ],
    },
    '1.2.2': {
      items: [
        { a: 'music', s: 'carlist', ar: ['الأغاني من السيارة من البلايليست الصح', 'لما تشغّل أغنية من شاشة السيارة والتطبيق مقفول، التشغيل بقى يكمل من نفس القايمة اللي اخترتها بدل أغاني مقترحة، والقوايم في السيارة بتتحدّث أول ما تقفل التطبيق.'], en: ['Car music plays from the right playlist', 'Playing a song from the car screen while Sahra is closed now carries on inside the list you picked instead of suggested songs, and the car lists update as soon as you leave the app.'] },
        { a: 'tiles', s: 'widgetglass', ar: ['ويدجت بتصميم جديد', 'ويدجت الشاشة الرئيسية بقت زجاجية شفافة بلون كحلي ولمسة دهبية هادية.'], en: ['A new widget look', 'The home-screen widgets are now translucent navy glass with a soft gold accent.'] },
      ],
    },
    '1.2.1': {
      items: [
        { a: 'music', s: 'playing', ar: ['الأغنية اللي شغالة باينة', 'في أي قايمة، الأغنية اللي بتشتغل دلوقتي لونها دهبي وعليها خط جنبها وصورتها عليها أعمدة بتتحرك، فتفرّقها عن باقي الأغاني.'], en: ['The playing song stands out', 'In every list, the song that is playing now is gold with a bar beside it and moving bars on its cover, so you can tell it from the rest.'] },
      ],
    },
    '1.2.0': {
      items: [
        { a: 'music', s: 'reorder', ar: ['ترتيب القايمة بيتحفظ', 'ترتيب الأغاني اللي بتغيّره بالسحب بقى يفضل زي ما هو، ومبقاش بيرجع لمكانه الأول بعد مزامنة يوتيوب.'], en: ['Your playlist order stays', 'A song order you set by dragging now stays put, and no longer jumps back after YouTube syncs.'] },
        { a: 'signed', s: 'marks', ar: ['علامة تسجيل الدخول صح', 'كل منصة (نتفليكس، شاهد، OSN+، ديزني+، واتش ات وغيرهم) بقت تظهر مسجّل أو غير مسجّل حسب حالتك الفعلية، ومبقاش بيكتب مسجّل وانت خارج.'], en: ['Honest signed-in marks', 'Every platform (Netflix, Shahid, OSN+, Disney+, WATCH IT and more) now shows signed in or signed out as you really are, no longer "signed in" after you left.'] },
      ],
    },
    '1.1.9': {
      items: [
        { a: 'tiles', ar: ['الترند: أفلام ومسلسلات في صفحة واحدة', 'صفحة الترند بقت فيها قسم للأفلام وقسم للمسلسلات تحت بعض، من غير ما تبدّل بينهم.'], en: ['Trending: films and series on one page', 'The Trending page now shows a Films section and a Series section one under the other, with no switching.'] },
        { a: 'music', ar: ['ترتيب القوايم والأغاني', 'رتّب قوايمك بالأحدث أو الأقدم أو الاسم أو عدد الأغاني، ورتّب الأغاني جوه أي قايمة بالاسم أو الفنان من غير ما ترتيبها الأصلي يتغير.'], en: ['Sort playlists and songs', 'Sort your playlists by newest, oldest, name or song count, and sort the songs inside any playlist by title or artist without changing its saved order.'] },
      ],
    },
    '1.1.8': {
      items: [
        { a: 'tiles', s: 'savefolder', ar: ['تحميلات ستارديما', 'أول تحميل فيديو بيسألك تحفظه فين، وتقدر تغيّر الفولدر بعد كده من الإعدادات. أغاني الكرتون اللي نزّلتها بتظهر في تبويب التحميلات.'], en: ['Stardima downloads', 'The first video download asks where to save it, and you can change the folder later in Settings. Cartoon songs you downloaded now show in the Downloads tab.'] },
        { a: 'tabs', s: 'titlepage', ar: ['كمّل المشاهدة بيفتح صفحة العمل', 'الضغط على عمل في كمّل المشاهدة في ستارديما بيفتح صفحته زي الـIPTV بدل ما يشغّل على طول.'], en: ['Continue watching opens the title page', 'Tapping a title in Stardima’s Continue watching opens its page, like IPTV, instead of playing right away.'] },
        { a: 'smooth', s: 'keepname', ar: ['أسماء الأفلام زي ما هي', 'اقتراحات «لأنك شاهدت» بتعرض اسم الفيلم زي ما هو في قايمتك من غير ترجمة.'], en: ['Titles stay as they are', 'The “Because you watched” suggestions show titles as named in your playlist, never translated.'] },
      ],
    },
    '1.1.7': {
      items: [
        { a: 'tabs', ar: ['كمّل المشاهدة وقايمتي في ستارديما', 'تبويبين جداد في ستارديما: كمّل المشاهدة بشريط تقدّم لكل عمل وكل حلقة، وقايمتي بتحفظ اللي عايز ترجعله، وهي نفسها على كل أجهزتك. كل موقع جاهز جاي بعد كده هيبقى فيه الاتنين.'], en: ['Continue watching and My list on Stardima', 'Two new Stardima tabs: Continue watching with a progress bar on each title and episode, and My list to keep what you want to come back to, the same on all your devices. Every ready site from now on gets both.'] },
        { a: 'tiles', ar: ['زرار للسيرفرات وزرار للحلقات', 'في مشغل ستارديما بقى زرار منفصل بيفتح قايمة السيرفرات وزرار تاني للحلقات والمواسم، والحلقة اللي وقفت عندها بتكمّل من مكانها.'], en: ['Separate Servers and Episodes buttons', 'The Stardima player now has one button for the video servers and another for episodes and seasons. An episode left half-way carries on from there.'] },
        { a: 'smooth', ar: ['البحث بالأعمال بس', 'البحث في ستارديما بيعرض الأفلام والمسلسلات بس، من غير حلقات منفصلة. الحلقات بتلاقيها جوه صفحة العمل.'], en: ['Search shows works only', 'Stardima search lists films and series only, not single episodes. The episodes are inside each title\'s page.'] },
        { a: 'home', ar: ['ترتيب أحلى', 'شلنا الشرايط السودة من صور الأغاني في خلفية الرئيسية، وصلحنا تداخل النقط مع صف كمّل المشاهدة.'], en: ['Tidier look', 'No more black bands on the song covers behind the home screen, and the banner dots no longer overlap the Continue watching row.'] },
      ],
    },
    '1.1.6': {
      items: [
        { a: 'music', ar: ['استورد قوايمك', 'من المكتبة ← القوايم ← استيراد قايمة: الزق لينك قايمة من أنغامي أو سبوتيفاي أو ديزر أو يوتيوب، وسهرة تلاقي الأغاني وتحفظها، وتقدر تكمل في الخلفية.'], en: ['Import your playlists', 'Library > Playlists > Import playlist: paste a playlist link from Anghami, Spotify, Deezer or YouTube, and Sahra finds the songs and saves them, and can keep going in the background.'] },
        { a: 'smooth', ar: ['الأغاني في مشغل أندرويد نفسه', 'على الموبايل الأغنية الجاية بتبدأ لوحدها من غير وقفة حتى في العربية والشاشة مقفولة، والصوت بيرجع لوحده بعد المكالمة، والسكيب لأي جزء بيكمل على طول.'], en: ['Songs in Android\'s own player', 'On phones the next song starts by itself with no pause, even in the car with the screen off, the sound comes back by itself after a call, and a skip anywhere plays on at once.'] },
        { a: 'tabs', ar: ['رتّب الأغاني بسهولة', 'اسحب الأغنية لأي مكان في القايمة، ولو وقفت عند الطرف القايمة بتطلع أو تنزل لوحدها لحد أولها أو آخرها.'], en: ['Reorder songs easily', 'Drag a song anywhere in the list; hold it at the edge and the list scrolls by itself, all the way to the top or bottom.'] },
      ],
    },
    '1.1.5': {
      items: [
        { a: 'adblock', ar: ['ستارديما جوه سهرة', 'من أي لينك ← مواقع جاهزة: أفلام ومسلسلات ستارديما بشاشات سهرة، من غير إعلانات ولا صفحات بتفتح لوحدها، وتقدر تحمّل الحلقات.'], en: ['Stardima inside Sahra', 'Any link > Ready sites: Stardima films and series on Sahra screens, with no ads or pop-ups, and you can download episodes.'] },
        { a: 'music', ar: ['أغاني الكرتون بالكلمات', 'تبويب أغاني الكرتون في ستارديما: كل أغاني الموقع بقوايمها، وبتشتغل في مشغل سهرة بكلماتها ماشية مع الأغنية.'], en: ['Cartoon songs with their words', 'A cartoon songs tab in Stardima: all the site\'s songs and lists, playing in Sahra\'s music player with their words in time.'] },
        { a: 'tiles', ar: ['الويدجت بيشغّل على طول', 'لما تدوس على أغنية في الويدجت، شاشة الأغنية بتفتح وتشتغل.'], en: ['The widget plays straight away', 'Tap a song on the widget and its song screen opens and plays.'] },
        { a: 'smooth', ar: ['العربية من غير ما تفتح سهرة', 'في Android Auto الأغنية اللي تختارها بتشتغل حتى لو سهرة مقفولة على الموبايل، بعد ما تسمح مرة واحدة بـ"الظهور فوق التطبيقات".'], en: ['The car, with Sahra closed', 'In Android Auto, a song you pick plays even when Sahra is closed on the phone, after you allow "Display over other apps" once.'] },
        { a: 'tabs', ar: ['تبويبات المشغل', 'الكلمات والجاي والقايمة والتعليقات بقوا صف واحد مترتب تحت المشغل.'], en: ['Player tabs', 'Lyrics, Up next, Queue and Comments are now one even row under the player.'] },
      ],
    },
    '1.1.4': {
      items: [
        { a: 'signed', ar: ['ادخل على التلفزيون بكود QR', 'التلفزيون بيعرض كود، امسحه من موبايلك (الإعدادات ← حسابك ← دخّل تلفزيون بكود QR) والتلفزيون يدخل على حسابك على طول.'], en: ['Sign in on the TV with a QR code', 'The TV shows a code. Scan it on your phone (Settings > Your account > Sign in a TV with a QR code) and the TV signs in to your account.'] },
      ],
    },
    '1.1.3': {
      items: [
        { a: 'account', ar: ['نفس الحاجة على كل أجهزتك', 'المفضلة واللايكات والبلايليستات وآخر اللي سمعته وقايمتي في IPTV بقوا زي بعض على كل جهاز فاتح حسابك.'], en: ['The same on all your devices', 'Favourites, likes, playlists, songs played lately and your IPTV list now match on every device signed in to your account.'] },
        { a: 'music', ar: ['في سجل يوتيوب', 'اللي بتسمعه وتتفرج عليه في سهرة بيتضاف لسجلك في يوتيوب ويوتيوب ميوزك. تقدر تقفلها من الإعدادات.'], en: ['In your YouTube history', 'What you play in Sahra goes into your YouTube and YouTube Music history. You can turn this off in Settings.'] },
        { a: 'smooth', ar: ['"شغّل الفيديو بس" بالصوت', 'المواقع اللي بتبعت الصورة والصوت كل واحد لوحده، زي واتش ات، بقت بتشتغل بالصوت.'], en: ['"Play video only" with sound', 'Sites that send the picture and the sound separately, like WATCH IT, now play with sound.'] },
        { a: 'home', ar: ['تقدر تخفي بانر سهرتك', 'زرار X على بانر سهرتك في الرئيسية بيخفيه، ولسه تقدر تفتحها من الإعدادات.'], en: ['Hide the recap banner', 'An X on the recap banner at home hides it. You can still open your recap from Settings.'] },
      ],
    },
    '1.1.2': {
      items: [
        { a: 'home', ar: ['يوتيوب أقرب للحقيقي', 'المشاهدات بتظهر تحت كل فيديو، والعناوين العربي بتيجي بلغتها، والاشتراكات بتنزل للآخر، والمقترحات والشورتس من حسابك لو سجلت دخول يوتيوب جوه سهرة.'], en: ['YouTube, closer to the real thing', 'Views under every video, Arabic titles in Arabic, subscriptions that scroll to the end, and suggestions and Shorts from your own account once you sign in to YouTube in Sahra.'] },
        { a: 'music', ar: ['تعليقات يوتيوب ميوزك', 'في مشغل الأغاني تبويب تعليقات. ولو الأغنية ليها فيديو، تختار تعليقات الأغنية أو الفيديو.'], en: ['YouTube Music comments', 'The music player has a Comments tab. When a song has a video too, pick the song\'s comments or the video\'s.'] },
        { a: 'smooth', ar: ['الصوت في العربية', 'لو النت قطع لحظة، الأغنية بتكمل من نفس الثانية بدل ما تسكت.'], en: ['Sound in the car', 'If the internet drops for a moment, the song carries on from the same second instead of going quiet.'] },
        { a: 'suggest', ar: ['ترشيحات IPTV', 'لو الترشيحات في الرئيسية مظهرتش، سهرة بتحاول تجيبها تاني لوحدها.'], en: ['IPTV suggestions', 'If the suggestions on the start screen don\'t show, Sahra tries again by itself.'] },
      ],
    },
    '1.1.1': {
      items: [
        { a: 'account', ar: ['رابط للغرفة', 'شارك رابط الغرفة بدل الكود: بيفتح سهرة على طول على ويندوز وماك وأندرويد. وتقدر تحط للغرفة كلمة سر.'], en: ['A link for your room', 'Share the room link instead of the code: it opens Sahra straight away on Windows, Mac and Android. You can also give the room a password.'] },
        { a: 'music', ar: ['البلايليست من فوق', 'الأغنية اللي بتضيفها لقايمة بتظهر في أولها، مش في آخرها.'], en: ['Newest on top', 'A song you add to a playlist now shows at the top, not the bottom.'] },
        { a: 'smooth', ar: ['الأغنية الجاية من غير قطع', 'الأغنية اللي بعدها مبقتش بتشتغل ثانية وتقف وتبدأ من الأول.'], en: ['The next song plays smoothly', 'The next song no longer plays a second, goes quiet and starts over.'] },
        { a: 'tiles', ar: ['زراير أوضح في العربية', 'في Android Auto زرار العشوائي والتكرار بقوا زي أي مشغل: نقطة تحتهم لما يكونوا شغالين.'], en: ['Clearer buttons in the car', 'In Android Auto, shuffle and repeat now look like any player: a dot under them when on.'] },
      ],
    },
    '1.1.0': {
      items: [
        { a: 'smooth', ar: ['فيديوهات يوتيوب مبقتش بتقف', 'الفيديو مبقاش بيقلب شاشة سودة ويقف بعد دقيقة، ولو وقف لوحده سهرة بتشغله تاني من نفس الدقيقة.'], en: ['YouTube videos keep playing', 'Videos no longer turn black and stop after a minute, and if one stops by itself Sahra starts it again from the same minute.'] },
        { a: 'resume', ar: ['الفيديو في الركن', 'لما تفتح القناة أو أي صفحة تانية، الفيديو بيكمل في شباك صغير في الركن. دوس عليه ترجعله.'], en: ['Video in the corner', 'Open the channel or any other page and the video goes on in a small window in the corner. Tap it to go back.'] },
        { a: 'suggest', ar: ['مقترحات وتعليقات زي يوتيوب', 'الرئيسية فيها مقترحات لك، والتعليقات بقت درج بيطلع من تحت، وفي الاشتراكات تختار فيديوهات أو شورتس.'], en: ['Suggestions and comments like YouTube', 'Home has picks for you, comments open in a drawer from the bottom, and Subscriptions lets you pick Videos or Shorts.'] },
        { a: 'account', ar: ['سهرتك', 'ملخص سنتك في سهرة: أكتر اللي اتفرجت عليه وسمعته وقنواتك على يوتيوب، في صفحات تقدر تشاركها.'], en: ['Your Sahra year', 'A recap of your year in Sahra: what you watched and heard most and your YouTube channels, in pages you can share.'] },
        { a: 'trending', ar: ['فيديو البانر بيتغير', 'فيديو التريند في البانر بقى بيتبدل زي الفيلم والمسلسل.'], en: ['A changing banner video', 'The trending video on the banner now takes turns like the film and series.'] },
      ],
    },
    '1.0.9': {
      items: [
        { a: 'home', ar: ['يوتيوب حقيقي جوا سهرة', 'رئيسية بأقسام (موسيقى، ألعاب، أخبار، رياضة، مباشر)، وصفحة فيديو فيها التعليقات والمقترحات والسرعة والجودة والترجمة، وصفحات القنوات، وبحث باقتراحات وفلاتر.'], en: ['Real YouTube inside Sahra', 'A home page with categories (music, gaming, news, sports, live), a video page with comments, up next, speed, quality and captions, channel pages, and search with suggestions and filters.'] },
        { a: 'eps', ar: ['شورتس واشتراكاتك', 'اسحب بين الشورتس زي التطبيق. وصفحة لاشتراكاتك وجديد قنواتك، ومكتبة فيها اللي بتكمله واللايكات وقوايمك.'], en: ['Shorts and your subscriptions', 'Swipe through Shorts like the app. A page for your subscriptions and their new videos, and a library with what to continue, your likes and your playlists.'] },
        { a: 'music', ar: ['على حساب يوتيوب بتاعك', 'اللايك والاشتراك والحفظ في قايمة، وكمان لايكات وقوايم الموسيقى، بقوا على حساب يوتيوب نفسه. سجل دخول مرة واحدة ودوس "سماح".'], en: ['On your YouTube account', 'Like, subscribe and save to a playlist, plus your music likes and playlists, now live on your YouTube account itself. Sign in once and tap Allow.'] },
        { a: 'trending', ar: ['البانر بيتغير', 'الفيلم والمسلسل الترند في البانر بقوا بيتبدلوا كل شوية بدل ما يفضلوا ثابتين.'], en: ['A changing banner', 'The trending film and series on the banner now take turns instead of staying the same.'] },
      ],
    },
    '1.0.8': {
      items: [
        { a: 'music', ar: ['اسمع من غير نت', 'تقدر تحمّل أي أغنية أو ألبوم أو قايمة أو الأغاني اللي عاملها لايك جوا سهرة، وتسمعهم لما النت يقطع.'], en: ['Listen with no internet', 'Download any song, album, playlist or your liked songs inside Sahra, and play them when the internet is off.'] },
        { a: 'cloud', ar: ['التحميلات في مكتبتك', 'قسم التحميلات فيه المساحة والتقدم، وتقدر توقف وتكمل، وتختار الجودة، وWi‑Fi بس، وتحميل ذكي لأغانيك.'], en: ['Downloads in your library', 'The Downloads part shows space and progress, with pause and resume, quality, Wi‑Fi only, and smart downloads of your songs.'] },
      ],
    },
    '1.0.7': {
      items: [
        { a: 'signed', ar: ['التحقق بقى يعدّي', 'لما موقع يطلب "أنا مش روبوت" من Cloudflare، سهرة بتفتح الصفحة تاني بطريقة الفحص بيقبلها، فالخانة بتعدّي بدل ما تفضل تلف.'], en: ['The robot check goes through', 'When a site shows Cloudflare\'s "I\'m not a robot" check, Sahra loads the page again in a way the check accepts, so it passes instead of spinning.'] },
        { a: 'music', ar: ['مكتبتك في العربية', 'في Android Auto بقت تظهر الأغاني اللي عاملها لايك وقوايمك من حساب YouTube Music بتاعك.'], en: ['Your library in the car', 'Android Auto now shows the songs you liked and your playlists from your YouTube Music account.'] },
        { a: 'eps', ar: ['من غير رسالة عالقة', 'رسالة "الفيديو مش بيحمّل" مبقتش بتفضل ظاهرة لما ترجع لورا في الحلقة، وبتختفي أول ما الصورة تتحرك.'], en: ['No stuck message', 'The "video is not loading" note no longer stays after you jump back in an episode, and it goes away once the picture moves.'] },
      ],
    },
    '1.0.6': {
      items: [
        { a: 'tiles', ar: ['ويدجت على الموبايل', 'على أندرويد تقدر تحط على الشاشة الرئيسية ويدجت "أكمل المشاهدة" وويدجت للأغنية الشغالة، وتصغرهم لحد سطر واحد.'], en: ['Widgets on your phone', 'On Android you can put a Continue watching widget and a Now playing widget on the home screen, and shrink them down to one line.'] },
        { a: 'music', ar: ['سهرة في العربية', 'سهرة بقت بتظهر في Android Auto: أغانيك المفضلة وآخر اللي سمعته وقوايمك، والبحث بالصوت. خلي سهرة مفتوحة على الموبايل.'], en: ['Sahra in the car', 'Sahra now shows in Android Auto: your liked songs, recent plays and playlists, with voice search. Keep Sahra open on the phone.'] },
        { a: 'trending', ar: ['صورة المغني بتظهر', 'كارت المغني الترند مبقاش بيفضل أسود: لو صورته اتأخرت بيحاول تاني أو بيحط صورة تانية له.'], en: ['The singer\'s picture shows', 'The trending singer card no longer stays black: when its picture is slow it tries again or shows another one.'] },
        { a: 'home', ar: ['من غير خط', 'الخط الغريب اللي كان بيظهر وانت بتنزل في الشاشة الرئيسية على الويندوز اختفى.'], en: ['No more stray line', 'The thin line that showed while scrolling the Windows home screen is gone.'] },
      ],
    },
    '1.0.5': {
      items: [
        { a: 'music', ar: ['شاشة الأغنية ثابتة', 'الأغنية بتفتح في مكانها من أول لحظة، وصورتها بمقاس واحد ثابت، وزرار الإيقاف بيستجيب كل مرة.'], en: ['A steady song screen', 'The song opens in its place from the first moment, its cover keeps one size, and Pause answers every press.'] },
        { a: 'home', ar: ['البانر لحد فوق', 'على الموبايل صورة كل كارت واصلة لحد أعلى الشاشة، والكلام مبقاش فوق صورة الأغنية، والرجوع من أول كارت بيوديك لآخر كارت.'], en: ['The banner to the top', 'On phones every card\'s picture reaches the top of the screen, the words no longer cover the song, and Back on the first card goes to the last.'] },
        { a: 'signed', ar: ['أنا مش روبوت', 'خانات "أنا مش روبوت" بتشتغل جوا المواقع اللي بتفتحها من التطبيق.'], en: ['I\'m not a robot', 'The "I\'m not a robot" checks work inside the sites you open from the app.'] },
        { a: 'eps', ar: ['الحلقة بتقف لما تخرج', 'لما تخرج من حلقة أو فيلم أو قناة بيقف على طول، من غير صوت في الخلفية.'], en: ['Leaving stops the episode', 'Leaving an episode, a film or a channel stops it at once, with no sound left playing behind.'] },
        { a: 'trending', ar: ['البانر كامل والمغني بيتغير', 'كارت المغني بيلف على أكتر المغنيين سماعاً، وكروت الفيلم والمسلسل والفيديو رجعت للبانر.'], en: ['A full banner, a changing singer', 'The singer card goes round the most played singers, and the film, series and video cards are back in the banner.'] },
        { a: 'tiles', ar: ['كروت التابلت بمقاس واحد', 'على التابلت كل الكروت بنفس المقاس، والأيقونة فوق الاسم من غير ما تغطيه.'], en: ['One size on tablets', 'On tablets every source card has the same size, with the icon above the name, never over it.'] },
      ],
    },
    '1.0.4': {
      items: [
        { a: 'home', ar: ['البانر كامل على الموبايل', 'الصورة بتظهر كاملة بشكلها الطبيعي، والبانر ثابت مبيطلعش وينزل، وشريط جديد بيبين انت في أنهي كارت.'], en: ['The whole banner on phones', 'The picture shows whole in its own shape, the banner keeps one height, and a new bar shows which card you are on.'] },
        { a: 'eps', ar: ['الترند بيفتح من البلايليست', 'لما تدوس على فيلم أو مسلسل ترند وموجود عندك، بيفتح على طول وتتفرج.'], en: ['Trending opens from your playlist', 'Tap a trending film or series that your playlist has, and it opens ready to watch.'] },
        { a: 'music', ar: ['الكلمات بمزاجك', 'على الموبايل الكلمات والطابور مقفولين وتفتحهم بزرار، وصورة الأغنية الجديدة بتظهر في النص على طول.'], en: ['Lyrics when you want them', 'On phones the lyrics and queue stay folded until you open them, and the next song\'s cover appears right in the middle.'] },
      ],
    },
    '1.0.3': {
      items: [
        { a: 'music', ar: ['حيطة الأغاني', 'لما آخر حاجة تكون أغنية، وراها حيطة من أغانيك بتتحرك بهدوء، والأغنية قدامها في برواز.'], en: ['A wall of songs', 'When your last play is a song, a wall of your songs drifts slowly behind it, with the song framed in front.'] },
        { a: 'home', ar: ['نقط بتتملى', 'النقطة الحالية في البانر بتتملى لحد ما الكارت يتغير، وبتظهر من الأول.'], en: ['Dots that fill', 'The banner\'s current dot fills up until the next card, and the dots show from the start.'] },
      ],
    },
    '1.0.2': {
      items: [
        { a: 'home', ar: ['بانر بيتبدل', 'فوق الشاشة: آخر حاجة اتفرجت عليها، وبعدها فيلم ومسلسل ومغني وفيديو ترند بيتبدلوا، بصورهم كبيرة.'], en: ['A banner that changes', 'At the top: what you watched last, then a trending film, series, singer and video taking turns, with big pictures.'] },
        { a: 'suggest', ar: ['أسهم في الصفوف', 'متابعة المشاهدة والمقترحات فيهم أسهم يمين وشمال توصلك لآخر الصف.'], en: ['Arrows on the rows', 'Continue watching and the suggestions have arrows to reach the end of the row.'] },
        { a: 'music', ar: ['صفحة موسيقى مرتبة', 'زي يوتيوب ميوزك: المود فوق، وبعدها استمع تاني، واختيارات سريعة، وميكسات ليك، ومكتبتك، والجديد، والأكثر سماعًا في مصر.'], en: ['A tidier music home', 'As in YouTube Music: moods on top, then Listen again, Quick picks, mixes for you, your library, new releases and the top in Egypt.'] },
        { a: 'smooth', ar: ['تغيير الأغنية أنعم', 'الأغنية الجديدة بتدخل بنعومة من غير ما تقف على جنب وتتنطط للنص.'], en: ['Smoother song changes', 'The next song slides in smoothly, without stopping at one side and jumping to the middle.'] },
      ],
    },
    '1.0.1': {
      items: [
        { a: 'music', ar: ['موسيقى أقوى', 'لايك ولا يعجبني، إضافة لقائمة، عشوائي وتكرار، مؤقت نوم، كلمات الأغاني، بحث بالصوت، وجودة الصوت، زي يوتيوب ميوزك وسبوتيفاي.'], en: ['A fuller music player', 'Like and dislike, add to a playlist, shuffle and repeat, a sleep timer, lyrics, voice search and sound quality, as in YouTube Music and Spotify.'] },
        { a: 'eps', ar: ['الطابور', 'من البحث ضيف أي أغنية للطابور وهتشتغل بعد الحالية، وتلاقيها في تاب الطابور جنب اللي جاي.'], en: ['Your queue', 'Add any song from search to the queue and it plays after this one. It sits in the Queue tab beside Up next.'] },
        { a: 'smooth', ar: ['شاشة الأغنية بتتسحب', 'اسحب شاشة الأغنية لتحت تتقفل، واسحب المشغل الصغير لفوق يفتحها، وفيه رجوع لصفحات الموسيقى.'], en: ['A song screen you can pull', 'Pull the song screen down to close it and the small player up to open it, with Back through the music pages.'] },
        { a: 'resume', ar: ['الأغنية بتبدأ أسرع', 'الأغاني بتبدأ أسرع، والعشوائي بيلف على أغاني القائمة بس.'], en: ['Songs start faster', "Songs start faster, and shuffle only plays the playlist's own songs."] },
        { a: 'signed', ar: ['الموسيقى على الموبايل', 'الأغنية بتظهر في الإشعارات وشاشة القفل وتتحكم فيها من هناك، وزرار تسجيل الدخول موجود.'], en: ['Music on your phone', 'The song shows in notifications and on the lock screen with its buttons, and Sign in is there.'] },
        { a: 'settings', ar: ['أيقونة الإعدادات', 'أيقونة الإعدادات بقت ترس واضح في كل الشاشات.'], en: ['Settings icon', 'The settings icon is a clear gear on every screen.'] },
        { a: 'resume', ar: ['أكمل المشاهدة في WATCH IT', 'لما تدوس على حاجة في صف أكمل المشاهدة جوه WATCH IT، بتفتح صفحة المسلسل الأول زي تطبيق WATCH IT، وتختار منها الحلقة.'], en: ['Continue watching on WATCH IT', "A tap in WATCH IT's Continue watching row now opens the show's page first, as WATCH IT's own app does, so you pick the episode there."] },
      ],
    },
    '1.0.0': {
      items: [
        { a: 'home', ar: ['شاشة بداية جديدة', 'آخر حاجة كنت بتتفرج عليها بتظهر كبيرة بصورتها فوق، وزر تابع بيكمّلها على طول.'], en: ['A new start screen', 'What you watched last fills the top with its picture, and Continue picks it up in one tap.'] },
        { a: 'tiles', ar: ['المصادر أوضح', 'كروت المصادر بقت أكبر ومسطّحة بألوان واضحة، وIPTV والمنصات في الأول.'], en: ['Clearer sources', 'The source cards are bigger and flat, in clear colours, with IPTV and the platforms first.'] },
        { a: 'suggest', ar: ['مقترحات لك', 'تحت متابعة المشاهدة: أعمال من قائمة IPTV على ذوقك، وتقييمها على IMDb كويس.'], en: ['Suggested for you', 'Under Continue watching: titles from your IPTV list that fit your taste and rate well on IMDb.'] },
        { a: 'eps', ar: ['الحلقات', 'زر الحلقة التالية وقائمة الحلقات داخل المشغّل، وكل حلقة تعرض لحد فين وصلت فيها.'], en: ['Episodes', 'A Next episode button and an episode list in the player, and every episode shows how far you got.'] },
        { a: 'resume', ar: ['كمّل من مكانك', 'مكان واحد لكل مسلسل أو فيلم في متابعة المشاهدة، يفتح صفحة العمل ويكمّل من آخر حلقة فتحتها.'], en: ['Pick up where you left off', 'One place per title in Continue watching. It opens the title and resumes at the last episode you opened.'] },
        { a: 'clean', ar: ['أسماء نظيفة', 'اسم المسلسل ورقم الحلقة بس، من غير أسماء الملفات الطويلة.'], en: ['Clean names', 'Just the series and the episode number, without long file names.'] },
        { a: 'adblock', ar: ['حجب الإعلانات', 'الإعلانات والنوافذ والكروت الإعلانية جوه الصفحة، ومنها الإعلانات الجنسية، بتتشال على كل المواقع.'], en: ['Ads blocked', 'Ads, pop-ups and ad cards, adult ones included, are blocked on every site.'] },
        { a: 'tabs', ar: ['تبويبات زي المتصفح', 'أي رابط بيفتح في تبويب جديد جوه سهرة بدل نافذة صغيرة.'], en: ['Tabs like a browser', 'A link that opens a new tab now opens as a tab inside Sahra, not a small window.'] },
        { a: 'signed', ar: ['علامة تسجيل الدخول', 'كل منصة مسجّل فيها عليها علامة، ومنها WATCH IT وأمازون برايم.'], en: ['Signed-in marks', 'Every platform you are signed in to shows a mark, WATCH IT and Prime Video included.'] },
        { a: 'cloud', ar: ['الروابط على حسابك', 'الروابط المحفوظة بتظهر على أي جهاز، وتقدر تضيف رابط من جوه الفولدر نفسه.'], en: ['Links on your account', 'Saved links show on any device, and you can add a link from inside a folder.'] },
        { a: 'music', ar: ['شكل يوتيوب ميوزك', 'الموسيقى بشكل يوتيوب ميوزك: استمع مرة أخرى، واختيارات سريعة، وقوائمك تفتح كصفحة.'], en: ['YouTube Music look', 'Music looks like YouTube Music: Listen again, Quick picks, and playlists that open as a page.'] },
        { a: 'trending', ar: ['الترند وأين تشاهده', 'تبويب للترند، وبحث بيقولك العمل موجود فين: في قائمتك أو على المنصات.'], en: ['Trending and where to watch', 'A Trending tab, and a search that tells you where a title is: your playlist or the platforms.'] },
        { a: 'settings', ar: ['الإعدادات في كل مكان', 'زر الإعدادات في كل الشاشات وجوه المشغّل، والإعدادات متقسّمة أقسام.'], en: ['Settings everywhere', 'A settings button on every screen and in the player, with Settings split into sections.'] },
        { a: 'account', ar: ['حسابك', 'تغيير كلمة المرور، والخروج من كل الأجهزة، وإيميل لاسترداد كلمة المرور.'], en: ['Your account', 'Change your password, sign out of every device, and a recovery email for a forgotten password.'] },
        { a: 'prayer', ar: ['مواقيت الصلاة', 'كل مدن مصر الأول وبعدها باقي الدول، وبحث باسم المدينة أو المحافظة بالعربي أو الإنجليزي.'], en: ['Prayer times', 'Every Egyptian city first, then other countries, and a search by city or governorate in Arabic or English.'] },
        { a: 'smooth', ar: ['حركة أنعم', 'التنقل بين الشاشات والتبويبات والخروج من الأفلام والمسلسلات بقى أنعم، وIPTV بيفتح ملء الشاشة.'], en: ['Smoother moves', 'Moving between screens and tabs, and leaving a film or series, is smoother. IPTV opens full screen.'] },
      ],
    },
  };

  /** '0.6.0-test.3' -> '0.6.0' (a test build shows the notes of the version it leads to). */
  const base = (v) => String(v || '').split(/[-+]/)[0];

  /** -1, 0 or 1, comparing '0.10.2' and '0.9.9' as numbers. */
  function compare(a, b) {
    const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
    const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  /** The cards for this version in this language ([{ a, s, title, text }]), or null. `s` names a picture of that very change (see wnScene in app.js); `a` is the general animation used when there is none. */
  function notesFor(version, lang) {
    const n = NOTES[base(version)];
    if (!n || !n.items) return null;
    const l = lang === 'ar' ? 'ar' : 'en';
    return n.items.map((it) => { const [title, text] = it[l] || it.en; return { a: it.a, s: it.s, title, text }; });
  }

  /**
   * Show now? Only after an update: the version moved up since the last one seen, and it has notes.
   * hasData: this device ran Sahra before (an upgrade from a version older than this feature,
   * which never saved a seen version).
   */
  function shouldShow({ seen, current, hasData }) {
    current = base(current); seen = seen ? base(seen) : seen;
    if (!current || !NOTES[current]) return false;
    if (!seen) return !!hasData;
    return compare(current, seen) > 0;
  }

  /**
   * Decide with real storage. When the cards are not due, the version is remembered now; when they are,
   * it is remembered by markSeen once the person has closed them.
   * A test build (0.6.0-test.4) opens the cards once per build, even on a new install, so each new test
   * build shows its notes. A release opens them once after an update, and not again after its own test build.
   */
  function check(current, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const full = String(current || '');
    const ver = base(full);
    if (!store || !ver) return false;
    let seen = null, hasData = false;
    try {
      seen = store.getItem(SEEN_KEY);
      if (!seen) for (let i = 0; i < (store.length || 0); i++) { const k = store.key(i); if (k && k.startsWith('sahra.') && k !== SEEN_KEY) { hasData = true; break; } }
    } catch { return false; }
    const remember = () => { try { store.setItem(SEEN_KEY, full); } catch {} };
    if (full !== ver) { // a test build
      const show = !!NOTES[ver] && seen !== full;
      if (!show) remember();
      return show;
    }
    const show = shouldShow({ seen, current: ver, hasData });
    if (!show && (!seen || compare(ver, base(seen)) > 0)) remember();
    return show;
  }

  /** The person closed the cards for this version: don't open them by themselves again. */
  function markSeen(current, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (store && current) try { store.setItem(SEEN_KEY, String(current)); } catch {}
  }

  const api = { NOTES, SEEN_KEY, base, compare, notesFor, shouldShow, check, markSeen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();

/**
 * Famous songs to try. This site is public, so a song may only be added when its words are out of copyright.
 * The words are the original ones. The tune is not: Visuali makes its own from the words.
 */

/** @typedef {{title: string, by: string, words: string}} Famous */

/** @type {Record<string, Famous[]>} */
export const SONGBOOK = {
  English: [
    { title: 'Twinkle, Twinkle', by: 'Jane Taylor, 1806', words: `Twinkle, twinkle, little star,
How I wonder what you are!
Up above the world so high,
Like a diamond in the sky.
When the blazing sun is gone,
When he nothing shines upon,
Then you show your little light,
Twinkle, twinkle, all the night.` },
    { title: 'Amazing Grace', by: 'John Newton, 1779', words: `Amazing grace! how sweet the sound
That saved a wretch like me!
I once was lost, but now am found,
Was blind, but now I see.
Through many dangers, toils, and snares
I have already come;
'Tis grace has brought me safe thus far,
And grace will lead me home.` },
    { title: 'Auld Lang Syne', by: 'Robert Burns, 1788', words: `Should auld acquaintance be forgot,
And never brought to mind?
Should auld acquaintance be forgot,
And days o' lang syne?
For auld lang syne, my dear,
For auld lang syne,
We'll tak' a cup o' kindness yet,
For auld lang syne.` },
    { title: 'Danny Boy', by: 'Frederic Weatherly, 1913', words: `Oh, Danny Boy, the pipes, the pipes are calling
From glen to glen, and down the mountain side,
The summer's gone, and all the roses falling,
It's you, it's you must go and I must bide.` },
  ],
  বাংলা: [
    { title: 'একলা চলো রে', by: 'রবীন্দ্রনাথ ঠাকুর', words: `যদি তোর ডাক শুনে কেউ না আসে
তবে একলা চলো রে।
একলা চলো, একলা চলো,
একলা চলো, একলা চলো রে॥
যদি কেউ কথা না কয়,
ওরে ওরে ও অভাগা,
যদি সবাই থাকে মুখ ফিরায়ে
সবাই করে ভয়—
তবে পরান খুলে
ও তুই মুখ ফুটে তোর মনের কথা
একলা বলো রে॥` },
    { title: 'পুরানো সেই দিনের কথা', by: 'রবীন্দ্রনাথ ঠাকুর', words: `পুরানো সেই দিনের কথা
ভুলবি কি রে হায়।
ও সেই চোখের দেখা, প্রাণের কথা,
সে কি ভোলা যায়।
আয় আর-একটিবার আয় রে সখা,
প্রাণের মাঝে আয়।
মোরা সুখের দুখের কথা কব,
প্রাণ জুড়াবে তায়।` },
    { title: 'আগুনের পরশমণি', by: 'রবীন্দ্রনাথ ঠাকুর', words: `আগুনের পরশমণি
ছোঁয়াও প্রাণে।
এ জীবন পুণ্য করো
দহন-দানে॥
আমার এই দেহখানি
তুলে ধরো,
তোমার ওই দেবালয়ের
প্রদীপ করো—
নিশিদিন আলোক-শিখা
জ্বলুক গানে॥` },
    { title: 'খাঁচার ভিতর অচিন পাখি', by: 'লালন', words: `খাঁচার ভিতর অচিন পাখি
কেমনে আসে যায়
ধরতে পারলে মন-বেড়ী
দিতাম তাহার পায়॥
আট কুঠরী নয় দরজা-আঁটা,
মধ্যে মধ্যে ঝলকা-কাটা,
তার উপর আছে সদর-কোঠা—
আয়না-মহল তায়॥` },
  ],
  हिन्दी: [
    { title: 'छाप तिलक सब छीनी', by: 'अमीर ख़ुसरो', words: `छाप तिलक सब छीनी रे
मोसे नैना मिलाइके
बात अगम कह दीनी रे
मोसे नैना मिलाइके
गोरी गोरी बईयाँ, हरी हरी चूड़ियाँ
बईयाँ पकड़ हर लीनी रे
मोसे नैना मिलाइके
बल बल जाऊं मैं तोरे रंग रजवा
अपनी सी रंग दीनी रे
मोसे नैना मिलाइके` },
    { title: 'राम रतन धन पायो', by: 'मीराबाई', words: `पायो जी मैंने राम रतन धन पायो
वस्तु अमोलिक दी मेरे सतगुरु
कृपा कर अपनायो
जनम जनम की पूँजी पाई
जग में सभी खोवायो
सत की नाव खेवटिया सतगुरु
भवसागर तर आयो
मीरा के प्रभु गिरिधर नागर
हरख हरख जस गायो` },
    { title: 'मैं नहिं माखन खायो', by: 'सूरदास', words: `मैया मोरी मैं नहिं माखन खायो
भोर भयो गैयन के पाछे
मधुवन मोहिं पठायो
चार पहर बंसीबट भटक्यो
साँझ परे घर आयो
मैं बालक बहिंयन को छोटो
छींको किहि बिधि पायो
ग्वाल बाल सब बैर परे हैं
बरबस मुख लपटायो` },
    { title: 'कबीर के दोहे', by: 'कबीर', words: `बुरा जो देखन मैं चला
बुरा न मिलिया कोय
जो दिल खोजा आपना
मुझसे बुरा न कोय
बड़ा हुआ तो क्या हुआ
जैसे पेड़ खजूर
पंथी को छाया नहीं
फल लागै अति दूर` },
  ],
};

/** @param {string} words */
export const isFamous = (words) => Object.values(SONGBOOK).some((songs) => songs.some((song) => song.words === words));

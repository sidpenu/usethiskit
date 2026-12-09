---
updated: 2026-12-07
steps:
  - title: Choose your pictures
    text: Pick one picture or many, as JPG, PNG or WebP. On a computer you can drop them onto the page.
  - title: Set the size
    text: Type the longest side in dots, press one of the common sizes, or switch to percent. Or choose a size from the list, such as an Instagram post or a YouTube thumbnail, and slide the frame over the part to keep.
  - title: Save the results
    text: Each picture shows its size before and after. Download them one by one, or all as one ZIP file.
goodToKnow:
  - With Custom, the shape of a picture is kept. It is never stretched or cropped.
  - With a size from the list, the part inside the frame is kept and saved at exactly that size. One picture at a time.
  - The sizes in the list were read on Instagram's, Meta's and YouTube's own help pages on 7 December 2026.
  - A picture is never made larger. One that is already the size you set, or smaller, is left alone, and the tool says so.
  - A JPG stays a JPG, a PNG stays a PNG, and see-through parts of a PNG stay see-through.
  - A WebP picture stays WebP where the browser can write WebP. Safari cannot, and writes a PNG there.
  - The results carry no hidden details such as the place and time of a photo.
  - A phone photo taken upright comes out upright.
  - Pictures of more than about 16 million dots are first brought under that, because phones cannot draw larger ones.
questions:
  - q: Are my pictures uploaded?
    a: No. They are resized on your own device, inside your browser. UseThisKit never receives them. You can check this yourself by switching on airplane mode. The tool keeps working.
  - q: What is a dot?
    a: A picture is a grid of coloured dots, also called pixels. A photo from a phone is about 4000 dots wide. A screen shows about 1500 to 2500 across.
  - q: What if my picture is too small for the size I chose?
    a: Then the part in the frame is saved at the size it has, in the right shape, and the tool says so. It never makes a picture larger, because that only makes it blurry.
  - q: Which size should I choose?
    a: 1920 suits a full screen. 1080 suits social media and messages. 640 is enough for a small picture in an email.
  - q: Why is my resized PNG not much smaller?
    a: A PNG stores every dot exactly, so it shrinks only with the number of dots. For photos, Compress Image gives far smaller files.
tested: The sizes are worked out by unit-tested arithmetic. In browser tests with made-up pictures, a 640 by 400 picture set to a longest side of 320 came out 320 by 200, half size by percent came out the same, a smaller picture kept its size, and two pictures were saved as one ZIP. With a size from the list, a made-up 3000 by 3000 picture in four colours gave a 1080 by 1080 Instagram square of only the corner the frame was moved to with the keyboard, a 1280 by 720 HD picture of the corner it was dragged to, and a frame with too few dots was saved at 600 by 600 with a plain note. Not tested with large photos from real phones, and the sizes were not tried by uploading to Instagram or YouTube.
---

## Why resize a picture

A photo straight from a phone is far larger than most uses need. A form with a size limit rejects it, an email with ten of them bounces, and a web page that shows it loads slowly.

Fewer dots is the simplest cure. A photo brought from 4000 to 1920 dots across has less than a quarter of the dots, and on a screen it looks the same.

## What this tool does

You set one size, and every picture you add is made to fit it. The longest side gets the size you chose and the other side follows, so nothing is stretched.

## Sizes from the list

Choose a size such as an Instagram post, a Story, a YouTube thumbnail or a Full HD screen, and a frame of that shape appears on your picture. Drag it to the part you want, and make it larger or smaller with its corner or the slider. The part in the frame is saved at exactly that size.

Where the sizes come from, read on 7 December 2026:

- Instagram square (1080 × 1080) and tall (1080 × 1440): [Instagram Help Center](https://help.instagram.com/1631821640426723), which keeps photos up to 1080 wide, from 1.91:1 to 3:4.
- Story (1440 × 2560, 9:16): [Meta's guide for Stories](https://www.facebook.com/business/ads-guide/image/instagram-story).
- YouTube thumbnail (3840 × 2160, 16:9): [YouTube Help](https://support.google.com/youtube/answer/72431).
- HD (1280 × 720) and Full HD (1920 × 1080): [YouTube Help](https://support.google.com/youtube/answer/6375112).

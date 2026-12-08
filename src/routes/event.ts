import express from 'express';
import Event from '../models/event';
import {
  validateCreateReq,
  validateEditReq,
  orderByDate,
  EventObj,
  validateUploadEvents,
} from '../helpers/event';
import { countView } from '../helpers/analytics';
import { checkMod } from '../helpers/mod';
import { v4 as uuid } from 'uuid';
import '../types/session';

const router = express.Router();

router.post('/create', async (req, res) => {
  countView(req, true);
  const obj = validateCreateReq(req.body);

  if (typeof obj === 'string') {
    console.log(`Event creation aborted because: ${obj}`);
    res.json({ success: false, reason: obj });
  } else {
    let id = uuid();

    while (await Event.exists({ id: id })) {
      id = uuid();
    }

    obj.id = id;

    await Event.create(obj);
    console.log(`Event created with id: ${id}`);

    res.json({ success: true, id: id });
  }
});

router.post('/:id/edit', async (req, res) => {
  const id = req.params.id;

  if (req.session.auth && (await checkMod(req.session.usr as string))) {
    const obj = validateEditReq(req.body);

    if (typeof obj === 'string') {
      console.log(`Event Editing aborted because: ${obj}`);
      res.json({ success: false, reason: obj });
    } else {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id: _, accepted: __, ...updatedObj } = obj;

      const result = await Event.updateOne(
        { id: id },
        {
          $set: {
            image: updatedObj.image,
            title: updatedObj.title,
            org: updatedObj.org,
            startTime: updatedObj.startTime,
            endTime: updatedObj.endTime,
            loc: updatedObj.loc,
            description: updatedObj.description,
            tags: updatedObj.tags,
            email: updatedObj.email,
          },
        },
        { ignoreUndefined: true },
      );
      console.log(result);
      res.json({ success: result.modifiedCount == 1 });
    }
  } else {
    res.json({ success: false });
  }
});

router.post('/batch_upload', async (req, res) => {
  if (Object.prototype.hasOwnProperty.call(req.body, 'events')) {
    const [events, status] = await validateUploadEvents(req.body.events);
    console.log(`Event creation status: ${status}`);

    events.forEach(async (event) => {
      await Event.create(event);
      console.log(`Event created with id: ${event.id}`);
    });

    res.json({ success: true, status: status });
  } else {
    res.json({ success: false, reason: 'No events provided!' });
  }
});

router.post('/get/:start/:num/:skip', async (req, res) => {
  const limit = parseInt(req.params.num);
  const skip = parseInt(req.params.skip);

  const data = await Event.find({
    startTime: { $gt: new Date(parseInt(req.params.start)) },
    endTime: { $gt: Date.now() },
    accepted: 1,
  })
    .lean()
    .sort({ startTime: 1 })
    .skip(skip)
    .limit(limit)
    .exec();

  const events = orderByDate(data as EventObj[]);

  res.json({ success: true, events: events });
});

// Adapted from https://stackoverflow.com/a/28440633
router.get('/img/:eventId', async (req, res) => {
  countView(req, true);
  const event = (await Event.findOne({
    id: req.params.eventId,
  }).exec()) as EventObj | null;

  if (event) {
    const data = event.image;

    if (data.includes('|')) {
      const dataArr = data.split('|');
      const img = Buffer.from(dataArr[1], 'base64');

      res.writeHead(200, {
        'Content-Type': dataArr[0],
        'Content-Length': img.length,
      });
      res.end(img);
    } else {
      res.redirect(data);
    }
  } else {
    res.json({ success: false, reason: '404 not found' });
  }
});

router.post('/accept', async (req, res) => {
  if (
    req.session.auth &&
    req.body.id &&
    (await checkMod(req.session.usr as string))
  ) {
    const result = await Event.updateOne({ id: req.body.id }, { accepted: 1 });
    res.json({ success: result.modifiedCount == 1 });
  } else {
    res.json({ success: false });
  }
});

router.post('/reject', async (req, res) => {
  if (
    req.session.auth &&
    req.body.id &&
    (await checkMod(req.session.usr as string))
  ) {
    const result = await Event.updateOne({ id: req.body.id }, { accepted: -1 });
    res.json({ success: result.modifiedCount == 1 });
  } else {
    res.json({ success: false });
  }
});

router.post('/hide', async (req, res) => {
  if (req.session.auth && req.body.id) {
    const result = await Event.updateOne({ id: req.body.id }, { accepted: 0 });
    res.json({ success: result.modifiedCount == 1 });
  } else {
    res.json({ success: false });
  }
});

export default router;

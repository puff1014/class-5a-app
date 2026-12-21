import {
  collection, deleteField, doc, getDocs, query, runTransaction, serverTimestamp, where,
} from 'firebase/firestore';
import { updateJg82Correction } from '../lib/jg82-correction.js';

// Keep permission checks in the project's existing Firestore rules.
// Read matching document references before using them in the web transaction.
export async function requestJg82FirestoreCorrection(db, input, actor) {
  const wrapDocument = snapshot => ({
    ref:snapshot.ref, id:snapshot.id, exists:snapshot.exists(),
    data:() => snapshot.data(), get:field => snapshot.get(field),
  });
  const collectionQuery = (path, filters = []) => ({
    doc:id => doc(db, path, id),
    where:(field, op, value) => collectionQuery(path, [...filters, where(field,op,value)]),
    query:query(collection(db,path),...filters),
  });
  const adapter = {
    doc:path => doc(db,path),
    collection:collectionQuery,
    runTransaction:execute => runTransaction(db, native => {
      const read = async target => {
        if (!target.query) return wrapDocument(await native.get(target));
        const found = await getDocs(target.query);
        const docs = (await Promise.all(found.docs.map(item => native.get(item.ref))))
          .filter(item => item.exists())
          .map(wrapDocument);
        return { docs, empty:docs.length === 0 };
      };
      return execute({
        get:read, getAll:(...targets) => Promise.all(targets.map(read)),
        set:(reference,data,options) => native.set(reference,data,options),
        update:(reference,data) => native.update(reference,data),
      });
    }),
  };
  const result = await updateJg82Correction(adapter,input,actor,{deleteField,serverTimestamp,now:() => new Date()});
  if (result.status === 200) return result;
  if (result.conflicts?.includes('insufficientCoins')) {
    throw new Error('這筆訂正需扣回先前發放的錢幣，剩餘錢幣不足，請找老師協助。');
  }
  if (result.conflicts?.includes('futureAssignment')) throw new Error('作業日期還沒到，當天起可登記完成。');
  throw new Error('訂正或結算資料已有變更，請確認最新畫面後再操作。');
}

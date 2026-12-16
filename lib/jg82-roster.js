import { jg82DefaultStudents } from './jg82-default-students.js';

export function createJg82Roster(db, defaultStudents = jg82DefaultStudents) {
  const students = db.collection('artifacts/class-5a-app/public/data/students');
  const defaultStudentIds = new Set(defaultStudents.map(student => student.id));

  async function sourceOf(transaction, studentId) {
    if ((await transaction.get(students.doc(studentId))).exists) return 'firestore';
    if (!defaultStudentIds.has(studentId)) return null;
    const roster = await transaction.get(students.limit(1).select());
    return roster.empty ? 'default' : null;
  }

  async function list() {
    const roster = await students.select('name').get();
    if (roster.empty) return { source: 'default', students: defaultStudents };
    return {
      source: 'firestore',
      students: roster.docs.map(student => ({ id: student.id, name: student.get('name') })),
    };
  }

  return { sourceOf, list };
}

// The sign-in and create-account form says what is wrong: Android's web view shows no bubble for a broken rule.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8').replace(/\r\n/g, '\n');

const body = read('app.js').match(/const authProblem = \(user, pass\) => (\{\n[\s\S]*?\n    \});/);
const authProblem = new Function('return (user, pass) => ' + body[1])();

test('an email, a space, a short name or a short password each get a message', () => {
  assert.equal(authProblem('name@gmail.com', 'secret123'), 'auth.badEmail');
  assert.equal(authProblem('ali hassan', 'secret123'), 'auth.badUser');
  assert.equal(authProblem('ab', 'secret123'), 'auth.badUser');
  assert.equal(authProblem('ali_1', '12345'), 'auth.badPass');
});

test('a good name passes, also with the space a TV keyboard adds after a word', () => {
  assert.equal(authProblem('Ali.Hassan ', 'secret123'), '');
});

test('the form leaves the checking to the app, and every message is in both languages', () => {
  assert.match(read('index.html'), /<form id="authForm"[^>]*novalidate/);
  for (const k of ['auth.badEmail', 'auth.badUser', 'auth.badPass']) assert.equal(read('util.js').split(`'${k}':`).length, 3, k);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { _buildIntervals, _isInIntervals } = require('../services/cloudIpRanges');

test('buildIntervals mescla sobrepostos e ordena', () => {
  const list = _buildIntervals(['54.68.0.0/14', '54.70.0.0/16', '18.246.0.0/16', '10.0.0.0/8']);
  assert.equal(list.length, 3);
  assert.ok(list[0].start < list[1].start && list[1].start < list[2].start);
});

test('isInIntervals acerta IPs de nuvem dos vazamentos reais', () => {
  const list = _buildIntervals(['18.246.0.0/16', '54.68.0.0/14', '100.20.0.0/14', '35.80.0.0/12', '184.36.0.0/14']);
  for (const ip of ['18.246.218.215', '54.71.104.29', '100.23.104.14', '35.90.2.182', '35.91.215.233', '184.36.6.44']) {
    assert.equal(_isInIntervals(list, ip), true, ip);
  }
});

test('isInIntervals nao marca operadora nem IPv6', () => {
  const list = _buildIntervals(['54.68.0.0/14', '35.80.0.0/12']);
  for (const ip of ['172.56.10.10', '73.215.117.91', '191.58.140.23', '2a03:2880:f814:33::', '', 'abc']) {
    assert.equal(_isInIntervals(list, ip), false, ip);
  }
});

test('isInIntervals respeita bordas do intervalo', () => {
  const list = _buildIntervals(['100.20.0.0/14']);
  assert.equal(_isInIntervals(list, '100.20.0.0'), true);
  assert.equal(_isInIntervals(list, '100.23.255.255'), true);
  assert.equal(_isInIntervals(list, '100.24.0.0'), false);
  assert.equal(_isInIntervals(list, '100.19.255.255'), false);
});

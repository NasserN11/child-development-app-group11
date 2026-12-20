const { createOpenRouterAdapter } = require('../aiSummaryProvider');
const input = { role: 'parent', facts: [{ kind: 'events', total: 1 }] };
const budget = { limit: 1, limit_remaining: 1, limit_reset: null };
const reply = body => ({ ok: true, json: async () => body });

test.each([{limit: null}, {limit: 2}, {limit_reset: 'daily'}, {limit_remaining: 0}])(
  'blocks paid requests with unsafe budget %j', async override => {
    const fetchImpl = jest.fn().mockResolvedValue(reply({ data: {...budget, ...override} }));
    await expect(createOpenRouterAdapter({apiKey:'test', fetchImpl})(input)).rejects.toThrow();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

test('routes by price and extracts fact indices', async () => {
  const fetchImpl = jest.fn().mockResolvedValueOnce(reply({data: budget}))
    .mockResolvedValueOnce(reply({choices:[{finish_reason:'stop',message:{content:'{"highlights":[0]}'}}]}));
  expect(await createOpenRouterAdapter({apiKey:'test', fetchImpl})(input)).toEqual({highlights:[0]});
  const request = JSON.parse(fetchImpl.mock.calls[1][1].body);
  expect(request.model).toBe('deepseek/deepseek-v4.1-flash-1214');
  expect(request.provider.sort).toBe('price');
  expect(JSON.parse(request.messages[1].content)).toEqual(input.facts);
});

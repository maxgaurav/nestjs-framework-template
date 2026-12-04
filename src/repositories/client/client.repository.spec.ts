import { vi } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { ClientRepository } from './client.repository.js';
import { RandomByteGeneratorService } from '../../common/services/random-byte-generator/random-byte-generator.service.js';
import { ClientModel } from '../../databases/models/oauth/client.model.js';
import { getModelToken } from '@nestjs/sequelize';
import { Buffer } from 'buffer';
import { GrantTypes } from '../../auth/grant-types/grant-type-implementation.js';

describe('ClientRepository', () => {
  let service: ClientRepository;

  const randomByeGenerator = {
    generateRandomByte: (value: any) => value,
  };
  const model: typeof ClientModel = {
    findByPk: (value: any) => value,
    findOne: (value: any) => value,
    build: (value: any) => value,
  } as any;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClientRepository,
        {
          provide: RandomByteGeneratorService,
          useValue: randomByeGenerator,
        },
        {
          provide: getModelToken(ClientModel),
          useValue: model,
        },
      ],
    }).compile();

    service = module.get<ClientRepository>(ClientRepository);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should find or fail', async () => {
    const client: ClientModel = { id: 'test' } as any;
    const transaction = undefined;
    const findSpy = vi
      .spyOn(model, 'findByPk')
      .mockReturnValue(Promise.resolve(client));
    expect(await service.findOrFail('test', transaction)).toEqual(client);
    expect(findSpy).toHaveBeenCalledWith('test', {
      rejectOnEmpty: true,
      transaction,
    });
  });

  it('should create new oauth client', async () => {
    const client: ClientModel = {
      id: 'test',
      setAttributes: (value: any) => value,
      save: (value: any) => value,
    } as any;

    const transaction = undefined;

    const buildSpy = vi.spyOn(model, 'build').mockReturnValue(client);
    const setAttributeSpy = vi
      .spyOn(client, 'setAttributes')
      .mockReturnValue(client);
    const saveSpy = vi
      .spyOn(client, 'save')
      .mockReturnValue(Promise.resolve(client));

    const sample = 'sample';
    const generateSpy = vi
      .spyOn(randomByeGenerator, 'generateRandomByte')
      .mockReturnValue(Buffer.from(sample));
    expect(
      await service.create(
        'test',
        GrantTypes.ImplicitPassword,
        {},
        transaction,
      ),
    ).toEqual(client);
    expect(buildSpy).toHaveBeenCalled();
    expect(setAttributeSpy).toHaveBeenCalledWith({
      name: 'test',
      grant_type: GrantTypes.ImplicitPassword,
      secret: Buffer.from(sample).toString('hex'),
      redirect_uris: [],
      is_public: false,
      scopes: [],
    });
    expect(generateSpy).toHaveBeenCalledWith(40);
    expect(saveSpy).toHaveBeenCalledWith({ transaction });
  });

  it('should revoke client', async () => {
    const client: ClientModel = {
      id: 'test',
      setAttributes: (value: any) => value,
      save: (value: any) => value,
    } as any;

    const setAttributeSpy = vi
      .spyOn(client, 'setAttributes')
      .mockReturnValue(client);
    const saveSpy = vi
      .spyOn(client, 'save')
      .mockReturnValue(Promise.resolve(client));
    const transaction = undefined;

    expect(await service.revoke(client, transaction)).toEqual(client);
    expect(setAttributeSpy).toHaveBeenCalledWith({ is_revoked: true });
    expect(saveSpy).toHaveBeenCalledWith({ transaction });
  });

  it('should return client when searching with both client and secret and found', async () => {
    const client: ClientModel = { id: 'client', secret: 'secret' } as any;
    const findSpy = vi
      .spyOn(model, 'findOne')
      .mockReturnValue(Promise.resolve(client));
    const transaction = undefined;

    expect(
      await service.findForIdAndSecret(client.id, 'secret', transaction),
    ).toEqual(client);

    expect(findSpy).toHaveBeenCalledWith({
      where: { id: client.id, secret: client.secret, is_revoked: false },
      transaction,
    });
  });

  it('should return null when client is not found for id and secret', async () => {
    const client: ClientModel = { id: 'client', secret: 'secret' } as any;
    const findSpy = vi
      .spyOn(model, 'findOne')
      .mockReturnValue(Promise.resolve(null));
    const transaction = undefined;

    expect(
      await service.findForIdAndSecret(client.id, 'secret', transaction),
    ).toEqual(null);

    expect(findSpy).toHaveBeenCalledWith({
      where: { id: client.id, secret: client.secret, is_revoked: false },
      transaction,
    });
  });
});

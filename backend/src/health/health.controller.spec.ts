import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let controller: HealthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: HealthService,
          useValue: {
            liveness: jest.fn().mockReturnValue({
              status: 'ok',
              check: 'liveness',
              timestamp: '2026-08-16T12:00:00.000Z',
            }),
            readiness: jest.fn().mockResolvedValue({
              status: 'ok',
              check: 'readiness',
            }),
          },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should return status ok with timestamp', () => {
    const result = controller.check();

    expect(result).toEqual({
      status: 'ok',
      check: 'liveness',
      timestamp: expect.any(String),
    });
    expect(() => new Date(result.timestamp)).not.toThrow();
  });

  it('delegates the readiness check', async () => {
    await expect(controller.readiness()).resolves.toEqual({
      status: 'ok',
      check: 'readiness',
    });
  });
});

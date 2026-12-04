import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { firstValueFrom, from, Observable } from 'rxjs';
import { TransactionProviderService } from '../../services/transaction-provider/transaction-provider.service.js';

/**
 * Runs the handler in a managed transaction: committed when it succeeds, rolled back when it
 * throws
 */
@Injectable()
export class TransactionInterceptor implements NestInterceptor {
  constructor(private transactionProvider: TransactionProviderService) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return from(
      this.transactionProvider.createManaged(() =>
        firstValueFrom(next.handle()),
      ),
    );
  }
}

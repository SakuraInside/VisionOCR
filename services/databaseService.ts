import axios from 'axios';
import { RecognitionResult } from '../types';

export interface DatabaseConfig {
  endpoint: string;
}

export interface DatabaseStatus {
  connected: boolean;
  error?: string;
}

class DatabaseService {
  private config: DatabaseConfig | null = null;
  private apiBaseUrl: string = '';

  configure(config: DatabaseConfig) {
    this.config = config;
    // Преобразуем PostgreSQL URL в API endpoint
    // Предполагаем, что есть API сервер на порту 3001 или как указано в настройках
    const url = new URL(config.endpoint.replace('postgresql://', 'http://'));
    this.apiBaseUrl = `http://${url.hostname}:${url.port || '3001'}/api`;
  }

  async testConnection(): Promise<DatabaseStatus> {
    if (!this.config) {
      return { connected: false, error: 'Database not configured' };
    }

    try {
      const response = await axios.get(`${this.apiBaseUrl}/health`, {
        timeout: 5000
      });
      return { connected: response.status === 200 };
    } catch (error: any) {
      return {
        connected: false,
        error: error.message || 'Connection failed'
      };
    }
  }

  async saveRecognitionResult(result: RecognitionResult): Promise<boolean> {
    if (!this.config) {
      console.warn('Database not configured, skipping save');
      return false;
    }

    try {
      const response = await axios.post(`${this.apiBaseUrl}/ocr-results`, {
        id: result.id,
        timestamp: result.timestamp,
        detected_text: result.detectedText,
        object_description: result.objectDescription,
        confidence: result.confidence,
        image_url: result.imageUrl,
        bounding_box: result.box ? JSON.stringify(result.box) : null
      });

      return response.status === 201;
    } catch (error: any) {
      console.error('Failed to save recognition result:', error);
      return false;
    }
  }

  async getRecognitionResults(limit: number = 100): Promise<RecognitionResult[]> {
    if (!this.config) {
      console.warn('Database not configured, returning empty results');
      return [];
    }

    try {
      const response = await axios.get(`${this.apiBaseUrl}/ocr-results`, {
        params: { limit }
      });

      return response.data.map((item: any) => ({
        id: item.id,
        timestamp: item.timestamp,
        detectedText: item.detected_text,
        objectDescription: item.object_description,
        confidence: item.confidence,
        imageUrl: item.image_url,
        box: item.bounding_box ? JSON.parse(item.bounding_box) : undefined
      }));
    } catch (error: any) {
      console.error('Failed to fetch recognition results:', error);
      return [];
    }
  }

  async deleteRecognitionResult(id: string): Promise<boolean> {
    if (!this.config) {
      console.warn('Database not configured, skipping delete');
      return false;
    }

    try {
      const response = await axios.delete(`${this.apiBaseUrl}/ocr-results/${id}`);
      return response.status === 200;
    } catch (error: any) {
      console.error('Failed to delete recognition result:', error);
      return false;
    }
  }

  async exportToSQL(): Promise<string> {
    if (!this.config) {
      throw new Error('Database not configured');
    }

    try {
      const response = await axios.get(`${this.apiBaseUrl}/export/sql`);
      return response.data;
    } catch (error: any) {
      throw new Error(`Failed to export database: ${error.message}`);
    }
  }
}

export const databaseService = new DatabaseService();